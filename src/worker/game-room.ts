import { parseCardId } from "../shared/cards";
import {
  isValidEmote,
  type AvatarId,
  type EloChangeReport,
  type RoomClientMessage,
  type RoomSeatInfo,
  type RoomServerMessage,
  type RoomSettings,
  type RoomSnapshot
} from "../shared/protocol";
import {
  advanceTrick,
  createMatch,
  forfeitMatch,
  getLowestValueLegalCard,
  playCard,
  redactStateForSeat,
  startNextHand,
  type MatchState
} from "../shared/rules";
import { recordRankedMatchAndUpdateElo } from "./db";
import type { AuthenticatedPlayer, Env } from "./env";

const RANKED_TURN_TIMEOUT_MS = 25_000;
const RANKED_DISCONNECT_GRACE_MS = 45_000;
const PRIVATE_TURN_TIMEOUT_MS = 45_000;
const TRICK_RESOLVE_DELAY_MS = 2_100;
const EMOTE_COOLDOWN_MS = 2_000;
const IDLE_CLEANUP_MS = 60 * 60 * 1000;
const ELO_RETRY_DELAY_MS = 5_000;

interface StoredRoomState {
  roomCode: string;
  mode: "private" | "ranked";
  status: "lobby" | "playing" | "finished";
  settings: RoomSettings;
  hostProfileId: string | null;
  seats: Array<RoomSeatInfo | null>;
  match: MatchState | null;
  turnDeadlineAt: number | null;
  trickResolveAt: number | null;
  disconnectDeadlineBySeat: Record<number, number>;
  idleCleanupAt: number | null;
  lastEmoteByProfile: Record<string, number>;
  eloChanges: Record<string, EloChangeReport> | null;
  eloSettled: boolean;
  eloReason: "completed" | "forfeit" | null;
  eloRetryAt: number | null;
  lastStartingLeader: number;
}

function decodeNicknameHeader(raw: string | null): string | null {
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function sendJson(ws: WebSocket, msg: RoomServerMessage): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
  }
}

export class GameRoomDO {
  constructor(
    private readonly ctx: DurableObjectState,
    private readonly env: Env
  ) {
    this.ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data TEXT NOT NULL
      )`
    );
  }

  private loadState(): StoredRoomState | null {
    const rows = this.ctx.storage.sql
      .exec(`SELECT data FROM room_state WHERE id = 1`)
      .toArray() as Array<{ data: string }>;
    if (rows.length === 0) return null;
    return JSON.parse(rows[0].data) as StoredRoomState;
  }

  private saveState(state: StoredRoomState): void {
    this.ctx.storage.sql.exec(
      `INSERT INTO room_state (id, data) VALUES (1, ?)
       ON CONFLICT (id) DO UPDATE SET data = excluded.data`,
      JSON.stringify(state)
    );
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const now = Date.now();

    if (request.method === "POST" && url.pathname === "/internal/init-private") {
      const body = (await request.json()) as {
        roomCode: string;
        host: AuthenticatedPlayer;
        now?: number;
      };
      const state = await this.initPrivate(body.roomCode, body.host, body.now ?? now);
      return Response.json({ ok: true, roomCode: state.roomCode });
    }

    if (request.method === "POST" && url.pathname === "/internal/init-ranked") {
      const body = (await request.json()) as {
        roomCode: string;
        players: [AuthenticatedPlayer, AuthenticatedPlayer];
        now?: number;
      };
      const state = await this.initRanked(body.roomCode, body.players, body.now ?? now);
      return Response.json({ ok: true, roomCode: state.roomCode });
    }

    if (request.method === "GET" && url.pathname === "/internal/info") {
      const state = this.loadState();
      if (!state) return Response.json({ exists: false }, { status: 404 });
      return Response.json({
        exists: true,
        roomCode: state.roomCode,
        mode: state.mode,
        status: state.status,
        seatCount: state.settings.playerCount,
        occupiedCount: state.seats.filter(Boolean).length
      });
    }

    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const profileId = request.headers.get("x-profile-id");
    const nickname = decodeNicknameHeader(request.headers.get("x-nickname"));
    const avatar = (request.headers.get("x-avatar") ?? "moka") as AvatarId;
    const elo = Number(request.headers.get("x-elo") ?? "1000");
    if (!profileId || !nickname) {
      return new Response("Unauthorized", { status: 401 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    await this.connectSocket(
      server,
      { profileId, nickname, avatar, elo: Number.isFinite(elo) ? elo : 1000 }
    );
    return new Response(null, { status: 101, webSocket: client });
  }

  async initPrivate(
    roomCode: string,
    host: AuthenticatedPlayer,
    now = Date.now()
  ): Promise<StoredRoomState> {
    const state: StoredRoomState = {
      roomCode,
      mode: "private",
      status: "lobby",
      settings: {
        playerCount: 2,
        format: "single",
        obbligoDiBriscola: false,
        showLiveScore: true
      },
      hostProfileId: host.profileId,
      seats: [
        {
          seatIndex: 0,
          profileId: host.profileId,
          nickname: host.nickname,
          avatar: host.avatar,
          elo: host.elo,
          connected: false,
          disconnectedAt: null,
          isHost: true,
          rematchAccepted: false
        },
        null
      ],
      match: null,
      turnDeadlineAt: null,
      trickResolveAt: null,
      disconnectDeadlineBySeat: {},
      idleCleanupAt: now + IDLE_CLEANUP_MS,
      lastEmoteByProfile: {},
      eloChanges: null,
      eloSettled: false,
      eloReason: null,
      eloRetryAt: null,
      lastStartingLeader: 0
    };
    this.saveState(state);
    await this.syncAlarm(state);
    return state;
  }

  async initRanked(
    roomCode: string,
    players: [AuthenticatedPlayer, AuthenticatedPlayer],
    now = Date.now()
  ): Promise<StoredRoomState> {
    const initialLeader = Math.random() < 0.5 ? 0 : 1;
    const match = createMatch(
      {
        playerCount: 2,
        format: "single",
        obbligoDiBriscola: false,
        showLiveScore: false,
        mode: "ranked"
      },
      Math.random,
      initialLeader
    );
    const state: StoredRoomState = {
      roomCode,
      mode: "ranked",
      status: "playing",
      settings: {
        playerCount: 2,
        format: "single",
        obbligoDiBriscola: false,
        showLiveScore: false
      },
      hostProfileId: null,
      seats: players.map((p, idx) => ({
        seatIndex: idx,
        profileId: p.profileId,
        nickname: p.nickname,
        avatar: p.avatar,
        elo: p.elo,
        connected: false,
        disconnectedAt: now,
        isHost: false,
        rematchAccepted: false
      })),
      match,
      turnDeadlineAt: now + RANKED_TURN_TIMEOUT_MS,
      trickResolveAt: null,
      disconnectDeadlineBySeat: {
        0: now + RANKED_DISCONNECT_GRACE_MS,
        1: now + RANKED_DISCONNECT_GRACE_MS
      },
      idleCleanupAt: null,
      lastEmoteByProfile: {},
      eloChanges: null,
      eloSettled: false,
      eloReason: null,
      eloRetryAt: null,
      lastStartingLeader: initialLeader
    };
    this.saveState(state);
    await this.syncAlarm(state);
    return state;
  }

  async connectSocket(ws: WebSocket, player: AuthenticatedPlayer): Promise<void> {
    const state = this.loadState();
    if (!state) {
      this.ctx.acceptWebSocket(ws, [player.profileId]);
      sendJson(ws, { type: "error", code: "ROOM_NOT_FOUND", message: "Room does not exist" });
      try {
        ws.close(4004, "Room not found");
      } catch {
      }
      return;
    }

    let seatIdx = state.seats.findIndex((s) => s?.profileId === player.profileId);
    if (seatIdx === -1) {
      if (state.mode === "ranked" || state.status !== "lobby") {
        this.ctx.acceptWebSocket(ws, [player.profileId]);
        sendJson(ws, { type: "room_full" });
        try {
          ws.close(4003, "Room full");
        } catch {
        }
        return;
      }
      seatIdx = state.seats.findIndex((s) => s === null);
      if (seatIdx === -1) {
        this.ctx.acceptWebSocket(ws, [player.profileId]);
        sendJson(ws, { type: "room_full" });
        try {
          ws.close(4003, "Room full");
        } catch {
        }
        return;
      }
      const makeHost = state.hostProfileId === null;
      if (makeHost) state.hostProfileId = player.profileId;
      state.seats[seatIdx] = {
        seatIndex: seatIdx,
        profileId: player.profileId,
        nickname: player.nickname,
        avatar: player.avatar,
        elo: player.elo,
        connected: true,
        disconnectedAt: null,
        isHost: makeHost,
        rematchAccepted: false
      };
    } else {
      const seat = state.seats[seatIdx]!;
      seat.connected = true;
      seat.disconnectedAt = null;
      seat.nickname = player.nickname;
      seat.avatar = player.avatar;
      seat.elo = player.elo;
      delete state.disconnectDeadlineBySeat[seatIdx];
    }

    state.idleCleanupAt = null;
    this.ctx.acceptWebSocket(ws, [player.profileId]);
    ws.serializeAttachment(player);
    this.saveState(state);
    this.broadcastSnapshot(state);
    await this.syncAlarm(state);
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string") return;
    await this.handleMessage(ws, raw, Date.now());
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.handleClose(ws, Date.now());
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleClose(ws, Date.now());
  }

  async handleClose(ws: WebSocket, now = Date.now()): Promise<void> {
    const player = ws.deserializeAttachment() as AuthenticatedPlayer | null;
    const state = this.loadState();
    if (!player || !state) return;

    const remaining = this.ctx
      .getWebSockets(player.profileId)
      .filter((sock) => sock !== ws);
    if (remaining.length > 0) return;

    const seatIdx = state.seats.findIndex((s) => s?.profileId === player.profileId);
    if (seatIdx === -1) return;
    const seat = state.seats[seatIdx]!;
    seat.connected = false;
    seat.disconnectedAt = now;

    if (state.mode === "ranked" && state.status === "playing") {
      state.disconnectDeadlineBySeat[seatIdx] = now + RANKED_DISCONNECT_GRACE_MS;
    }

    const anyConnected = state.seats.some((s) => s?.connected);
    if (!anyConnected && (state.status === "lobby" || state.status === "finished")) {
      state.idleCleanupAt = now + IDLE_CLEANUP_MS;
    }

    this.saveState(state);
    this.broadcastSnapshot(state);
    await this.syncAlarm(state);
  }

  async alarm(): Promise<void> {
    await this.runTick(Date.now());
  }

  async runTick(now = Date.now()): Promise<void> {
    const state = this.loadState();
    if (!state) return;

    let changed = false;

    if (state.idleCleanupAt !== null && now >= state.idleCleanupAt && state.status !== "playing") {
      this.ctx.storage.sql.exec(`DELETE FROM room_state WHERE id = 1`);
      return;
    }

    if (
      state.mode === "ranked" &&
      state.status === "finished" &&
      !state.eloSettled &&
      state.eloRetryAt !== null &&
      now >= state.eloRetryAt
    ) {
      await this.settleRankedIfNeeded(state, state.eloReason ?? "completed", now);
      changed = true;
    }

    if (state.mode === "ranked" && state.status === "playing" && state.match) {
      for (const [seatKey, deadline] of Object.entries(state.disconnectDeadlineBySeat)) {
        const seatIndex = Number(seatKey);
        if (now >= deadline) {
          state.match = forfeitMatch(state.match, seatIndex);
          state.status = "finished";
          state.turnDeadlineAt = null;
          state.trickResolveAt = null;
          state.disconnectDeadlineBySeat = {};
          await this.settleRankedIfNeeded(state, "forfeit", now);
          this.saveState(state);
          this.broadcastSnapshot(state);
          await this.syncAlarm(state);
          return;
        }
      }
    }

    if (state.status === "playing" && state.match) {
      if (state.trickResolveAt !== null && now >= state.trickResolveAt) {
        state.match = advanceTrick(state.match);
        state.trickResolveAt = null;
        if (state.match.phase === "match_end") {
          state.status = "finished";
          state.turnDeadlineAt = null;
          if (state.mode === "ranked") {
            await this.settleRankedIfNeeded(state, "completed", now);
          }
          if (!state.seats.some((s) => s?.connected)) {
            state.idleCleanupAt = now + IDLE_CLEANUP_MS;
          }
        } else if (state.match.phase === "hand_end") {
          state.turnDeadlineAt = null;
          if (!state.seats.some((s) => s?.connected)) {
            state.idleCleanupAt = now + IDLE_CLEANUP_MS;
          }
        } else {
          state.turnDeadlineAt = now + this.turnTimeoutMs(state);
        }
        changed = true;
      } else if (
        state.match.phase === "playing" &&
        state.turnDeadlineAt !== null &&
        now >= state.turnDeadlineAt
      ) {
        const seat = state.match.currentTurn;
        const autoCard = getLowestValueLegalCard(
          state.match.hands[seat],
          state.match.currentTrick,
          state.match.trumpSuit,
          state.match.config.obbligoDiBriscola
        );
        state.match = playCard(state.match, seat, autoCard.id);
        if (state.match.phase === "trick_end") {
          state.trickResolveAt = now + TRICK_RESOLVE_DELAY_MS;
          state.turnDeadlineAt = null;
        } else {
          state.turnDeadlineAt = now + this.turnTimeoutMs(state);
        }
        changed = true;
      }
    }

    if (changed) {
      this.saveState(state);
      this.broadcastSnapshot(state);
    }
    await this.syncAlarm(state);
  }

  async handleMessage(ws: WebSocket, raw: string, now = Date.now()): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      sendJson(ws, { type: "error", code: "BAD_MESSAGE", message: "Invalid JSON" });
      return;
    }
    if (typeof parsed !== "object" || parsed === null || typeof (parsed as { type?: unknown }).type !== "string") {
      sendJson(ws, { type: "error", code: "BAD_MESSAGE", message: "Invalid message" });
      return;
    }
    const msg = parsed as RoomClientMessage;

    if (msg.type === "ping") {
      sendJson(ws, { type: "pong" });
      return;
    }

    const state = this.loadState();
    const player = ws.deserializeAttachment() as AuthenticatedPlayer | null;
    if (!state || !player) {
      sendJson(ws, { type: "error", code: "UNAUTHORIZED", message: "Not seated" });
      return;
    }

    const seatIdx = state.seats.findIndex((s) => s?.profileId === player.profileId);
    if (seatIdx === -1) {
      sendJson(ws, { type: "error", code: "NOT_SEATED", message: "Player is not in this room" });
      return;
    }

    if (msg.type === "emote") {
      if (!isValidEmote(msg.emoteId)) {
        sendJson(ws, { type: "error", code: "BAD_EMOTE", message: "Unknown emote" });
        return;
      }
      const lastSent = state.lastEmoteByProfile[player.profileId] ?? 0;
      if (now - lastSent < EMOTE_COOLDOWN_MS) {
        sendJson(ws, { type: "error", code: "RATE_LIMITED", message: "Wait before emoting again" });
        return;
      }
      state.lastEmoteByProfile[player.profileId] = now;
      this.saveState(state);
      const event: RoomServerMessage = {
        type: "emote",
        seatIndex: seatIdx,
        nickname: state.seats[seatIdx]!.nickname,
        emoteId: msg.emoteId,
        sentAt: now
      };
      for (const sock of this.ctx.getWebSockets()) {
        sendJson(sock, event);
      }
      return;
    }

    if (msg.type === "claim_seat") {
      if (state.mode !== "private" || state.status !== "lobby") {
        sendJson(ws, { type: "error", code: "INVALID_STATE", message: "Seats are locked" });
        return;
      }
      if (!Number.isInteger(msg.seatIndex) || msg.seatIndex < 0 || msg.seatIndex >= state.settings.playerCount) {
        sendJson(ws, { type: "error", code: "BAD_SEAT", message: "Invalid seat index" });
        return;
      }
      if (state.seats[msg.seatIndex] !== null) {
        sendJson(ws, { type: "error", code: "SEAT_TAKEN", message: "Seat is already occupied" });
        return;
      }
      const moving = state.seats[seatIdx]!;
      state.seats[seatIdx] = null;
      moving.seatIndex = msg.seatIndex;
      state.seats[msg.seatIndex] = moving;
      this.saveState(state);
      this.broadcastSnapshot(state);
      return;
    }

    if (msg.type === "update_settings") {
      if (state.mode !== "private" || state.status !== "lobby") {
        sendJson(ws, { type: "error", code: "INVALID_STATE", message: "Settings are locked" });
        return;
      }
      if (state.hostProfileId !== player.profileId) {
        sendJson(ws, { type: "error", code: "NOT_HOST", message: "Only the host can change settings" });
        return;
      }
      const patch = msg.settings ?? {};
      if (patch.playerCount !== undefined) {
        if (patch.playerCount !== 2 && patch.playerCount !== 4) {
          sendJson(ws, { type: "error", code: "BAD_SETTINGS", message: "Invalid player count" });
          return;
        }
        const seatedPlayers = state.seats.filter((s): s is RoomSeatInfo => s !== null);
        if (patch.playerCount === 2 && seatedPlayers.length > 2) {
          sendJson(ws, { type: "error", code: "TOO_MANY_PLAYERS", message: "Too many players for 1v1" });
          return;
        }
        if (patch.playerCount !== state.settings.playerCount) {
          const nextSeats: Array<RoomSeatInfo | null> = Array.from(
            { length: patch.playerCount },
            () => null
          );
          if (patch.playerCount === 4) {
            for (const s of seatedPlayers) nextSeats[s.seatIndex] = s;
          } else {
            seatedPlayers.forEach((s, idx) => {
              s.seatIndex = idx;
              nextSeats[idx] = s;
            });
          }
          state.seats = nextSeats;
          state.settings.playerCount = patch.playerCount;
        }
      }
      if (patch.format === "single" || patch.format === "bo3") {
        state.settings.format = patch.format;
      }
      if (typeof patch.obbligoDiBriscola === "boolean") {
        state.settings.obbligoDiBriscola = patch.obbligoDiBriscola;
      }
      if (typeof patch.showLiveScore === "boolean") {
        state.settings.showLiveScore = patch.showLiveScore;
      }
      this.saveState(state);
      this.broadcastSnapshot(state);
      return;
    }

    if (msg.type === "start_game") {
      if (state.mode !== "private" || state.status !== "lobby") {
        sendJson(ws, { type: "error", code: "INVALID_STATE", message: "Cannot start now" });
        return;
      }
      if (state.hostProfileId !== player.profileId) {
        sendJson(ws, { type: "error", code: "NOT_HOST", message: "Only the host can start" });
        return;
      }
      if (state.seats.some((s) => s === null)) {
        sendJson(ws, { type: "error", code: "SEATS_EMPTY", message: "Fill all seats before starting" });
        return;
      }
      const nextLeader = (state.lastStartingLeader + 1) % state.settings.playerCount;
      state.lastStartingLeader = nextLeader;
      state.match = createMatch(
        {
          playerCount: state.settings.playerCount,
          format: state.settings.format,
          obbligoDiBriscola: state.settings.obbligoDiBriscola,
          showLiveScore: state.settings.showLiveScore,
          mode: "private"
        },
        Math.random,
        nextLeader
      );
      state.status = "playing";
      state.eloChanges = null;
      state.eloSettled = false;
      state.eloReason = null;
      state.eloRetryAt = null;
      state.trickResolveAt = null;
      state.turnDeadlineAt = now + PRIVATE_TURN_TIMEOUT_MS;
      state.seats.forEach((s) => {
        if (s) s.rematchAccepted = false;
      });
      this.saveState(state);
      this.broadcastSnapshot(state);
      await this.syncAlarm(state);
      return;
    }

    if (msg.type === "play_card") {
      if (state.status !== "playing" || !state.match) {
        sendJson(ws, { type: "error", code: "INVALID_STATE", message: "No active hand" });
        return;
      }
      const parsed = parseCardId(msg.cardId);
      if (!parsed) {
        sendJson(ws, { type: "error", code: "INVALID_CARD", message: "Unknown card ID" });
        return;
      }
      if (state.match.currentTurn !== seatIdx) {
        sendJson(ws, { type: "error", code: "NOT_YOUR_TURN", message: "Wait for your turn" });
        return;
      }
      try {
        state.match = playCard(state.match, seatIdx, parsed.id);
      } catch (err) {
        sendJson(ws, {
          type: "error",
          code: "ILLEGAL_MOVE",
          message: err instanceof Error ? err.message : "Illegal move"
        });
        return;
      }
      if (state.match.phase === "trick_end") {
        state.trickResolveAt = now + TRICK_RESOLVE_DELAY_MS;
        state.turnDeadlineAt = null;
      } else {
        state.turnDeadlineAt = now + this.turnTimeoutMs(state);
      }
      this.saveState(state);
      this.broadcastSnapshot(state);
      await this.syncAlarm(state);
      return;
    }

    if (msg.type === "next_hand") {
      if (state.status !== "playing" || !state.match || state.match.phase !== "hand_end") {
        sendJson(ws, { type: "error", code: "INVALID_STATE", message: "Hand is not ready" });
        return;
      }
      state.match = startNextHand(state.match, Math.random);
      state.turnDeadlineAt = now + this.turnTimeoutMs(state);
      this.saveState(state);
      this.broadcastSnapshot(state);
      await this.syncAlarm(state);
      return;
    }

    if (msg.type === "request_rematch") {
      if (state.mode !== "ranked" || state.status !== "finished") {
        sendJson(ws, { type: "error", code: "INVALID_STATE", message: "Rematch unavailable" });
        return;
      }
      state.seats[seatIdx]!.rematchAccepted = true;
      const allAccepted = state.seats.every((s) => s !== null && s.rematchAccepted);
      if (allAccepted) {
        if (!state.eloSettled) {
          await this.settleRankedIfNeeded(state, state.eloReason ?? "completed", now);
          if (!state.eloSettled) {
            state.seats.forEach((s) => {
              if (s) s.rematchAccepted = false;
            });
            this.saveState(state);
            this.broadcastSnapshot(state);
            await this.syncAlarm(state);
            sendJson(ws, {
              type: "error",
              code: "SETTLEMENT_PENDING",
              message: "Previous match is still settling"
            });
            return;
          }
        }

        const profileIds = state.seats.map((s) => s!.profileId);
        let rematchReserved = false;
        try {
          const mm = this.env.MATCHMAKER.get(this.env.MATCHMAKER.idFromName("global"));
          const res = await mm.fetch("https://matchmaker.internal/internal/start-rematch", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ roomCode: state.roomCode, profileIds, now })
          });
          rematchReserved = res.ok;
        } catch {
          rematchReserved = false;
        }
        if (!rematchReserved) {
          state.seats.forEach((s) => {
            if (s) s.rematchAccepted = false;
          });
          this.saveState(state);
          this.broadcastSnapshot(state);
          sendJson(ws, {
            type: "error",
            code: "OPPONENT_BUSY",
            message: "Cannot start rematch right now"
          });
          return;
        }

        const nextLeader = (state.lastStartingLeader + 1) % 2;
        state.lastStartingLeader = nextLeader;
        state.match = createMatch(
          {
            playerCount: 2,
            format: "single",
            obbligoDiBriscola: false,
            showLiveScore: false,
            mode: "ranked"
          },
          Math.random,
          nextLeader
        );
        state.status = "playing";
        state.eloChanges = null;
        state.eloSettled = false;
        state.eloReason = null;
        state.eloRetryAt = null;
        state.trickResolveAt = null;
        state.disconnectDeadlineBySeat = {};
        state.turnDeadlineAt = now + RANKED_TURN_TIMEOUT_MS;
        state.seats.forEach((s) => {
          if (s) s.rematchAccepted = false;
        });
      }
      this.saveState(state);
      this.broadcastSnapshot(state);
      await this.syncAlarm(state);
      return;
    }

    if (msg.type === "return_to_lobby") {
      if (state.mode !== "private" || state.status !== "finished") {
        sendJson(ws, { type: "error", code: "INVALID_STATE", message: "Cannot return to lobby" });
        return;
      }
      state.status = "lobby";
      state.match = null;
      state.turnDeadlineAt = null;
      state.trickResolveAt = null;
      state.eloChanges = null;
      state.eloSettled = false;
      state.eloReason = null;
      state.eloRetryAt = null;
      this.saveState(state);
      this.broadcastSnapshot(state);
      await this.syncAlarm(state);
      return;
    }

    if (msg.type === "leave_table") {
      if (state.mode === "ranked" && state.status === "playing" && state.match) {
        state.match = forfeitMatch(state.match, seatIdx);
        state.status = "finished";
        state.turnDeadlineAt = null;
        state.trickResolveAt = null;
        state.disconnectDeadlineBySeat = {};
        await this.settleRankedIfNeeded(state, "forfeit", now);
        this.saveState(state);
        this.broadcastSnapshot(state);
        await this.syncAlarm(state);
        return;
      }

      if (state.mode === "private") {
        state.seats[seatIdx] = null;
        if (state.hostProfileId === player.profileId) {
          const nextHost = state.seats.find((s): s is RoomSeatInfo => s !== null) ?? null;
          state.hostProfileId = nextHost?.profileId ?? null;
          state.seats.forEach((s) => {
            if (s) s.isHost = s.profileId === state.hostProfileId;
          });
        }
        if (state.seats.every((s) => s === null)) {
          if (state.status === "playing") {
            state.status = "finished";
            state.turnDeadlineAt = null;
            state.trickResolveAt = null;
          }
          state.idleCleanupAt = now + IDLE_CLEANUP_MS;
        }
        this.saveState(state);
        this.broadcastSnapshot(state);
        await this.syncAlarm(state);
        try {
          ws.close(1000, "Left room");
        } catch {
        }
      }
    }
  }

  private turnTimeoutMs(state: StoredRoomState): number {
    return state.mode === "ranked" ? RANKED_TURN_TIMEOUT_MS : PRIVATE_TURN_TIMEOUT_MS;
  }

  private async settleRankedIfNeeded(
    state: StoredRoomState,
    reason: "completed" | "forfeit",
    now: number
  ): Promise<void> {
    if (state.mode !== "ranked" || state.eloSettled || !state.match) return;
    const seatA = state.seats[0];
    const seatB = state.seats[1];
    if (!seatA || !seatB) return;

    state.eloSettled = true;
    state.eloReason = reason;
    state.eloRetryAt = null;
    const summary = state.match.lastHandSummary;
    const scoreA = summary?.teamPoints[0] ?? 0;
    const scoreB = summary?.teamPoints[1] ?? 0;
    const winnerTeam = state.match.winnerTeam;
    const winnerId =
      winnerTeam === 0 ? seatA.profileId : winnerTeam === 1 ? seatB.profileId : null;

    try {
      const report = await recordRankedMatchAndUpdateElo(this.env.DB, {
        roomCode: state.roomCode,
        playerAId: seatA.profileId,
        playerBId: seatB.profileId,
        scoreA,
        scoreB,
        winnerId,
        reason,
        now
      });
      state.eloChanges = report;
      seatA.elo = report[seatA.profileId].newAllTime;
      seatB.elo = report[seatB.profileId].newAllTime;
    } catch {
      state.eloSettled = false;
      state.eloRetryAt = now + ELO_RETRY_DELAY_MS;
      return;
    }

    try {
      const mm = this.env.MATCHMAKER.get(this.env.MATCHMAKER.idFromName("global"));
      await mm.fetch("https://matchmaker.internal/internal/ranked-finished", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileIds: [seatA.profileId, seatB.profileId] })
      });
    } catch {
    }
  }

  private broadcastSnapshot(state: StoredRoomState): void {
    const sockets = this.ctx.getWebSockets();
    for (const sock of sockets) {
      const player = sock.deserializeAttachment() as AuthenticatedPlayer | null;
      if (!player) continue;
      const seatIndex = state.seats.findIndex((s) => s?.profileId === player.profileId);
      if (seatIndex === -1) continue;
      const snapshot: RoomSnapshot = {
        roomCode: state.roomCode,
        mode: state.mode,
        status: state.status,
        settings: { ...state.settings },
        hostProfileId: state.hostProfileId,
        seats: state.seats.map((s) => (s ? { ...s } : null)),
        turnDeadlineAt: state.turnDeadlineAt,
        disconnectDeadlineBySeat: { ...state.disconnectDeadlineBySeat },
        game: state.match ? redactStateForSeat(state.match, seatIndex) : null,
        eloChanges: state.eloChanges ? { ...state.eloChanges } : null
      };
      sendJson(sock, { type: "snapshot", snapshot });
    }
  }

  private async syncAlarm(state: StoredRoomState): Promise<void> {
    const candidates: number[] = [];
    if (state.trickResolveAt !== null) candidates.push(state.trickResolveAt);
    if (state.turnDeadlineAt !== null) candidates.push(state.turnDeadlineAt);
    for (const deadline of Object.values(state.disconnectDeadlineBySeat)) {
      candidates.push(deadline);
    }
    if (state.eloRetryAt !== null && !state.eloSettled) {
      candidates.push(state.eloRetryAt);
    }
    if (state.idleCleanupAt !== null && state.status !== "playing") {
      candidates.push(state.idleCleanupAt);
    }
    if (candidates.length === 0) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    await this.ctx.storage.setAlarm(Math.min(...candidates));
  }
}
