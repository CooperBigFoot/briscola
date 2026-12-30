import type {
  AvatarId,
  MatchmakerClientMessage,
  MatchmakerServerMessage
} from "../shared/protocol";
import { generateRoomCode } from "./db";
import type { AuthenticatedPlayer, Env } from "./env";

const FALLBACK_DELAY_MS = 10_000;
const TICK_INTERVAL_MS = 1_500;
const ACTIVE_RANKED_TTL_MS = 15 * 60 * 1000;

interface QueueRow {
  profile_id: string;
  nickname: string;
  avatar: string;
  elo: number;
  joined_at: number;
  fallback_sent: number;
}

function getToleranceForWait(waitMs: number): number {
  if (waitMs < 3_000) return 100;
  if (waitMs < 6_000) return 200;
  if (waitMs < 9_000) return 400;
  return Infinity;
}

function decodeNicknameHeader(raw: string | null): string | null {
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function sendJson(ws: WebSocket, msg: MatchmakerServerMessage): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
  }
}

export class MatchmakerDO {
  constructor(
    private readonly ctx: DurableObjectState,
    private readonly env: Env
  ) {
    this.ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS queue_entries (
        profile_id TEXT PRIMARY KEY,
        nickname TEXT NOT NULL,
        avatar TEXT NOT NULL,
        elo INTEGER NOT NULL,
        joined_at INTEGER NOT NULL,
        fallback_sent INTEGER NOT NULL DEFAULT 0
      )`
    );
    this.ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS active_ranked (
        profile_id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )`
    );
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/internal/ranked-finished") {
      const body = (await request.json()) as { profileIds?: string[] };
      for (const pid of body.profileIds ?? []) {
        this.ctx.storage.sql.exec(`DELETE FROM active_ranked WHERE profile_id = ?`, pid);
      }
      return Response.json({ ok: true });
    }

    if (request.method === "POST" && url.pathname === "/internal/start-rematch") {
      const body = (await request.json()) as {
        roomCode?: string;
        profileIds?: string[];
        now?: number;
      };
      const roomCode = body.roomCode;
      const profileIds = body.profileIds ?? [];
      const now = body.now ?? Date.now();
      this.cleanupExpiredLocks(now);
      if (!roomCode || profileIds.length < 2) {
        return Response.json({ ok: false, error: "BAD_REQUEST" }, { status: 400 });
      }
      for (const pid of profileIds) {
        const existing = this.ctx.storage.sql
          .exec(`SELECT room_code FROM active_ranked WHERE profile_id = ?`, pid)
          .toArray() as Array<{ room_code: string }>;
        if (existing.length > 0 && existing[0].room_code !== roomCode) {
          return Response.json({ ok: false, error: "OPPONENT_BUSY" }, { status: 409 });
        }
      }
      for (const pid of profileIds) {
        this.ctx.storage.sql.exec(`DELETE FROM queue_entries WHERE profile_id = ?`, pid);
        this.ctx.storage.sql.exec(
          `INSERT OR REPLACE INTO active_ranked (profile_id, room_code, created_at) VALUES (?, ?, ?)`,
          pid,
          roomCode,
          now
        );
      }
      return Response.json({ ok: true });
    }

    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const profileId = request.headers.get("x-profile-id");
    const nickname = decodeNicknameHeader(request.headers.get("x-nickname"));
    const avatar = (request.headers.get("x-avatar") ?? "moka") as AvatarId;
    const elo = Number(request.headers.get("x-elo") ?? "1000");
    if (!profileId || !nickname) {
      return new Response("Missing authenticated profile", { status: 401 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.connectSocket(
      server,
      { profileId, nickname, avatar, elo: Number.isFinite(elo) ? elo : 1000 },
      Date.now()
    );
    return new Response(null, { status: 101, webSocket: client });
  }

  connectSocket(ws: WebSocket, player: AuthenticatedPlayer, now = Date.now()): void {
    const existingSockets = this.ctx.getWebSockets(player.profileId);
    for (const prev of existingSockets) {
      if (prev !== ws) {
        sendJson(prev, {
          type: "error",
          code: "REPLACED",
          message: "Opened matchmaking in another tab or device."
        });
        try {
          prev.close(4001, "Replaced");
        } catch {
        }
      }
    }
    this.ctx.acceptWebSocket(ws, [player.profileId]);
    ws.serializeAttachment(player);
    this.cleanupExpiredLocks(now);
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string") return;
    await this.handleMessage(ws, raw, Date.now());
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const player = ws.deserializeAttachment() as AuthenticatedPlayer | null;
    if (player && this.ctx.getWebSockets(player.profileId).length === 0) {
      this.ctx.storage.sql.exec(`DELETE FROM queue_entries WHERE profile_id = ?`, player.profileId);
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  async alarm(): Promise<void> {
    await this.runTick(Date.now());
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
    const msg = parsed as MatchmakerClientMessage;

    const player = ws.deserializeAttachment() as AuthenticatedPlayer | null;
    if (!player) {
      sendJson(ws, { type: "error", code: "UNAUTHORIZED", message: "Missing identity" });
      return;
    }

    if (msg.type === "ping") {
      sendJson(ws, { type: "pong" });
      return;
    }

    if (msg.type === "leave_queue") {
      this.ctx.storage.sql.exec(`DELETE FROM queue_entries WHERE profile_id = ?`, player.profileId);
      sendJson(ws, { type: "left_queue" });
      await this.scheduleNextAlarm(now);
      return;
    }

    if (msg.type === "join_queue") {
      this.cleanupExpiredLocks(now);
      const activeRows = this.ctx.storage.sql
        .exec(`SELECT room_code FROM active_ranked WHERE profile_id = ?`, player.profileId)
        .toArray() as Array<{ room_code: string }>;
      if (activeRows.length > 0) {
        sendJson(ws, {
          type: "match_found",
          roomCode: activeRows[0].room_code,
          opponentNickname: "",
          opponentAvatar: "moka"
        });
        return;
      }

      this.ctx.storage.sql.exec(
        `INSERT INTO queue_entries (profile_id, nickname, avatar, elo, joined_at, fallback_sent)
         VALUES (?, ?, ?, ?, ?, 0)
         ON CONFLICT (profile_id) DO UPDATE SET
           nickname = excluded.nickname,
           avatar = excluded.avatar,
           elo = excluded.elo,
           joined_at = excluded.joined_at,
           fallback_sent = 0`,
        player.profileId,
        player.nickname,
        player.avatar,
        player.elo,
        now
      );

      await this.runTick(now);
      const stillQueued = this.ctx.storage.sql
        .exec(`SELECT profile_id FROM queue_entries WHERE profile_id = ?`, player.profileId)
        .toArray();
      if (stillQueued.length > 0) {
        const position = this.ctx.storage.sql
          .exec(`SELECT COUNT(*) AS cnt FROM queue_entries`)
          .toArray()[0] as { cnt: number };
        sendJson(ws, {
          type: "queued",
          elo: player.elo,
          tolerance: getToleranceForWait(0),
          waitMs: 0,
          position: Number(position.cnt)
        });
      }
    }
  }

  private cleanupExpiredLocks(now: number): void {
    this.ctx.storage.sql.exec(
      `DELETE FROM active_ranked WHERE created_at < ?`,
      now - ACTIVE_RANKED_TTL_MS
    );
  }

  async runTick(now = Date.now()): Promise<void> {
    this.cleanupExpiredLocks(now);
    const allRows = this.ctx.storage.sql
      .exec(
        `SELECT profile_id, nickname, avatar, elo, joined_at, fallback_sent
         FROM queue_entries
         ORDER BY joined_at ASC`
      )
      .toArray() as unknown as QueueRow[];

    const rows: QueueRow[] = [];
    for (const row of allRows) {
      if (this.ctx.getWebSockets(row.profile_id).length === 0) {
        this.ctx.storage.sql.exec(`DELETE FROM queue_entries WHERE profile_id = ?`, row.profile_id);
        continue;
      }
      rows.push(row);
    }

    const matchedIds = new Set<string>();
    for (let i = 0; i < rows.length; i++) {
      const a = rows[i];
      if (matchedIds.has(a.profile_id)) continue;
      for (let j = i + 1; j < rows.length; j++) {
        const b = rows[j];
        if (matchedIds.has(b.profile_id)) continue;
        if (a.profile_id === b.profile_id) continue;
        const maxWait = Math.max(now - a.joined_at, now - b.joined_at);
        const tolerance = getToleranceForWait(maxWait);
        if (Math.abs(a.elo - b.elo) <= tolerance) {
          matchedIds.add(a.profile_id);
          matchedIds.add(b.profile_id);
          await this.createRankedPair(a, b, now);
          break;
        }
      }
    }

    const remaining = this.ctx.storage.sql
      .exec(
        `SELECT profile_id, nickname, avatar, elo, joined_at, fallback_sent
         FROM queue_entries
         ORDER BY joined_at ASC`
      )
      .toArray() as unknown as QueueRow[];

    for (let idx = 0; idx < remaining.length; idx++) {
      const row = remaining[idx];
      const waitMs = Math.max(0, now - row.joined_at);
      const tolerance = getToleranceForWait(waitMs);
      const sockets = this.ctx.getWebSockets(row.profile_id);
      if (waitMs >= FALLBACK_DELAY_MS && row.fallback_sent === 0) {
        this.ctx.storage.sql.exec(
          `UPDATE queue_entries SET fallback_sent = 1 WHERE profile_id = ?`,
          row.profile_id
        );
        for (const ws of sockets) {
          sendJson(ws, { type: "fallback_available", waitMs });
        }
      } else {
        for (const ws of sockets) {
          sendJson(ws, {
            type: "queued",
            elo: row.elo,
            tolerance: Number.isFinite(tolerance) ? tolerance : -1,
            waitMs,
            position: idx + 1
          });
        }
      }
    }

    await this.scheduleNextAlarm(now);
  }

  private async createRankedPair(a: QueueRow, b: QueueRow, now: number): Promise<void> {
    const roomCode = generateRoomCode();
    this.ctx.storage.sql.exec(`DELETE FROM queue_entries WHERE profile_id IN (?, ?)`, a.profile_id, b.profile_id);
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO active_ranked (profile_id, room_code, created_at) VALUES (?, ?, ?)`,
      a.profile_id,
      roomCode,
      now
    );
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO active_ranked (profile_id, room_code, created_at) VALUES (?, ?, ?)`,
      b.profile_id,
      roomCode,
      now
    );

    let ok = false;
    try {
      const roomStub = this.env.GAME_ROOM.get(this.env.GAME_ROOM.idFromName(roomCode));
      const response = await roomStub.fetch("https://room.internal/internal/init-ranked", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          roomCode,
          players: [
            { profileId: a.profile_id, nickname: a.nickname, avatar: a.avatar, elo: a.elo },
            { profileId: b.profile_id, nickname: b.nickname, avatar: b.avatar, elo: b.elo }
          ],
          now
        })
      });
      ok = response.ok;
    } catch {
      ok = false;
    }

    if (!ok) {
      this.ctx.storage.sql.exec(`DELETE FROM active_ranked WHERE room_code = ?`, roomCode);
      for (const row of [a, b]) {
        if (this.ctx.getWebSockets(row.profile_id).length > 0) {
          this.ctx.storage.sql.exec(
            `INSERT OR IGNORE INTO queue_entries (profile_id, nickname, avatar, elo, joined_at, fallback_sent)
             VALUES (?, ?, ?, ?, ?, ?)`,
            row.profile_id,
            row.nickname,
            row.avatar,
            row.elo,
            row.joined_at,
            row.fallback_sent
          );
        }
      }
      return;
    }

    for (const ws of this.ctx.getWebSockets(a.profile_id)) {
      sendJson(ws, {
        type: "match_found",
        roomCode,
        opponentNickname: b.nickname,
        opponentAvatar: b.avatar as AvatarId
      });
    }
    for (const ws of this.ctx.getWebSockets(b.profile_id)) {
      sendJson(ws, {
        type: "match_found",
        roomCode,
        opponentNickname: a.nickname,
        opponentAvatar: a.avatar as AvatarId
      });
    }
  }

  private async scheduleNextAlarm(now: number): Promise<void> {
    const rows = this.ctx.storage.sql
      .exec(`SELECT COUNT(*) AS cnt FROM queue_entries`)
      .toArray() as Array<{ cnt: number }>;
    if (Number(rows[0]?.cnt ?? 0) > 0) {
      await this.ctx.storage.setAlarm(now + TICK_INTERVAL_MS);
    }
  }
}
