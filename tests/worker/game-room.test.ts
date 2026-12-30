import { describe, expect, it } from "vitest";
import { createGuestProfile } from "../../src/worker/db";
import type { Env } from "../../src/worker/env";
import { GameRoomDO } from "../../src/worker/game-room";
import type { RoomServerMessage, RoomSnapshot } from "../../src/shared/protocol";
import { FakeDoState, FakeSocket, createTestD1 } from "./test-harness";

function makeRoom(db: D1Database) {
  const state = new FakeDoState();
  const env = {
    DB: db,
    MATCHMAKER: {
      idFromName: (name: string) => name,
      get: () => ({ fetch: async () => new Response("ok") })
    }
  } as unknown as Env;
  const room = new GameRoomDO(state as unknown as DurableObjectState, env);
  return { state, room };
}

function lastSnapshot(socket: FakeSocket): RoomSnapshot {
  const snaps = socket
    .parsed<RoomServerMessage>()
    .filter((m): m is Extract<RoomServerMessage, { type: "snapshot" }> => m.type === "snapshot");
  return snaps[snaps.length - 1].snapshot;
}

describe("GameRoomDO authoritative multiplayer", () => {
  it("redacts hidden cards and live score in Ranked, enforces turns, handles timeout, and resolves forfeit", async () => {
    const db = createTestD1();
    const p1 = await createGuestProfile(db, { nickname: "Anna" });
    const p2 = await createGuestProfile(db, { nickname: "Luca" });
    const { room } = makeRoom(db);
    const t0 = Date.UTC(2026, 11, 29, 12, 0, 0);

    await room.initRanked(
      "RANK01",
      [
        { profileId: p1.profile.id, nickname: "Anna", avatar: "coin", elo: 1000 },
        { profileId: p2.profile.id, nickname: "Luca", avatar: "cup", elo: 1000 }
      ],
      t0
    );

    const s1 = new FakeSocket();
    const s2 = new FakeSocket();
    room.connectSocket(
      s1 as unknown as WebSocket,
      { profileId: p1.profile.id, nickname: "Anna", avatar: "coin", elo: 1000 }
    );
    room.connectSocket(
      s2 as unknown as WebSocket,
      { profileId: p2.profile.id, nickname: "Luca", avatar: "cup", elo: 1000 }
    );

    const snap1 = lastSnapshot(s1);
    const snap2 = lastSnapshot(s2);
    expect(snap1.game?.liveTeamPoints).toBeNull();
    expect(snap1.game?.ownCapturedPoints).toBeNull();
    expect("stock" in (snap1.game ?? {})).toBe(false);
    for (const oppCard of snap2.game!.ownHand) {
      expect(JSON.stringify(snap1)).not.toContain(`"${oppCard.id}"`);
    }

    const activeSeat = snap1.game!.currentTurn;
    const wrongSock = activeSeat === 0 ? s2 : s1;
    const activeSock = activeSeat === 0 ? s1 : s2;
    const activeSnap = activeSeat === 0 ? snap1 : snap2;

    await room.handleMessage(
      wrongSock as unknown as WebSocket,
      JSON.stringify({ type: "play_card", cardId: activeSnap.game!.ownHand[0].id }),
      t0 + 100
    );
    expect(wrongSock.last<RoomServerMessage>()?.type).toBe("error");

    await room.runTick(t0 + 26_000);
    const afterTimeout = lastSnapshot(activeSock);
    expect(afterTimeout.game?.currentTrick.length).toBe(1);

    await room.handleMessage(
      activeSock as unknown as WebSocket,
      JSON.stringify({ type: "emote", emoteId: "coffee" }),
      t0 + 26_100
    );
    await room.handleMessage(
      activeSock as unknown as WebSocket,
      JSON.stringify({ type: "emote", emoteId: "clap" }),
      t0 + 26_500
    );
    const emotes = s2.parsed<RoomServerMessage>().filter((m) => m.type === "emote");
    expect(emotes).toHaveLength(1);

    await room.handleClose(s1 as unknown as WebSocket, t0 + 27_000);
    expect(lastSnapshot(s2).status).toBe("playing");

    await room.runTick(t0 + 27_000 + 46_000);
    const finalSnap = lastSnapshot(s2);
    expect(finalSnap.status).toBe("finished");
    expect(finalSnap.game?.winnerTeam).toBe(1);
    expect(finalSnap.eloChanges?.[p1.profile.id].deltaAllTime).toBeLessThan(0);
    expect(finalSnap.eloChanges?.[p2.profile.id].deltaAllTime).toBeGreaterThan(0);
  });

  it("supports 2v2 private rooms with seat swap, room-full rejection, host handoff, full hand, and return to lobby", async () => {
    const db = createTestD1();
    const { room } = makeRoom(db);
    const t0 = 2_000_000;

    await room.initPrivate(
      "PRIV22",
      { profileId: "u0", nickname: "Host", avatar: "moka", elo: 1000 },
      t0
    );

    const sockets: FakeSocket[] = [];
    for (let i = 0; i < 4; i++) {
      const sock = new FakeSocket();
      room.connectSocket(
        sock as unknown as WebSocket,
        { profileId: `u${i}`, nickname: `P${i}`, avatar: "coin", elo: 1000 }
      );
      sockets.push(sock);
      if (i === 0) {
        await room.handleMessage(
          sock as unknown as WebSocket,
          JSON.stringify({
            type: "update_settings",
            settings: { playerCount: 4, format: "single", obbligoDiBriscola: true, showLiveScore: true }
          }),
          t0 + 5
        );
      }
    }

    const extra = new FakeSocket();
    room.connectSocket(
      extra as unknown as WebSocket,
      { profileId: "u4", nickname: "Extra", avatar: "sun", elo: 1000 }
    );
    expect(extra.last<RoomServerMessage>()?.type).toBe("room_full");

    await room.handleMessage(
      sockets[0] as unknown as WebSocket,
      JSON.stringify({ type: "start_game" }),
      t0 + 30
    );

    let tick = t0 + 100;
    while (lastSnapshot(sockets[0]).status === "playing") {
      const snap = lastSnapshot(sockets[0]);
      if (snap.game?.phase === "trick_end") {
        tick += 2200;
        await room.runTick(tick);
        continue;
      }
      const turn = snap.game!.currentTurn;
      const actorSock = sockets[turn];
      const actorSnap = lastSnapshot(actorSock);
      const legalId = actorSnap.game!.legalCardIds[0];
      await room.handleMessage(
        actorSock as unknown as WebSocket,
        JSON.stringify({ type: "play_card", cardId: legalId }),
        tick
      );
      tick += 200;
    }

    const ended = lastSnapshot(sockets[0]);
    expect(ended.status).toBe("finished");
    const [p0, p1] = ended.game!.lastHandSummary!.teamPoints;
    expect(p0 + p1).toBe(120);

    await room.handleMessage(
      sockets[0] as unknown as WebSocket,
      JSON.stringify({ type: "return_to_lobby" }),
      tick + 100
    );
    expect(lastSnapshot(sockets[0]).status).toBe("lobby");

    await room.handleMessage(
      sockets[0] as unknown as WebSocket,
      JSON.stringify({ type: "leave_table" }),
      tick + 200
    );
    expect(lastSnapshot(sockets[1]).hostProfileId).toBe("u1");
  });

  it("supports 1-tap Ranked rematch with swapped first leader", async () => {
    const db = createTestD1();
    const p1 = await createGuestProfile(db, { nickname: "A" });
    const p2 = await createGuestProfile(db, { nickname: "B" });
    const { room } = makeRoom(db);
    const t0 = Date.UTC(2026, 11, 29, 12, 0, 0);

    await room.initRanked(
      "REM001",
      [
        { profileId: p1.profile.id, nickname: "A", avatar: "coin", elo: 1000 },
        { profileId: p2.profile.id, nickname: "B", avatar: "cup", elo: 1000 }
      ],
      t0
    );
    const s1 = new FakeSocket();
    const s2 = new FakeSocket();
    room.connectSocket(s1 as unknown as WebSocket, { profileId: p1.profile.id, nickname: "A", avatar: "coin", elo: 1000 });
    room.connectSocket(s2 as unknown as WebSocket, { profileId: p2.profile.id, nickname: "B", avatar: "cup", elo: 1000 });
    const firstLeader = lastSnapshot(s1).game!.startingLeader;

    await room.handleMessage(s1 as unknown as WebSocket, JSON.stringify({ type: "leave_table" }), t0 + 10);
    expect(lastSnapshot(s2).status).toBe("finished");

    await room.handleMessage(s1 as unknown as WebSocket, JSON.stringify({ type: "request_rematch" }), t0 + 20);
    await room.handleMessage(s2 as unknown as WebSocket, JSON.stringify({ type: "request_rematch" }), t0 + 30);

    const rematch = lastSnapshot(s1);
    expect(rematch.status).toBe("playing");
    expect(rematch.game?.startingLeader).toBe((firstLeader + 1) % 2);
  });

  it("handles null and invalid cardId payloads cleanly and allows private leave_table during finished/playing", async () => {
    const db = createTestD1();
    const { room } = makeRoom(db);
    const t0 = 5_000_000;
    await room.initPrivate("PRV999", { profileId: "u0", nickname: "Host", avatar: "moka", elo: 1000 }, t0);
    const s0 = new FakeSocket();
    const s1 = new FakeSocket();
    await room.connectSocket(s0 as unknown as WebSocket, { profileId: "u0", nickname: "Host", avatar: "moka", elo: 1000 });
    await room.connectSocket(s1 as unknown as WebSocket, { profileId: "u1", nickname: "Guest", avatar: "coin", elo: 1000 });

    await room.handleMessage(s0 as unknown as WebSocket, "null", t0 + 5);
    expect(s0.last<RoomServerMessage>()).toMatchObject({ type: "error", code: "BAD_MESSAGE" });

    await room.handleMessage(s0 as unknown as WebSocket, JSON.stringify({ type: "start_game" }), t0 + 10);
    await room.handleMessage(s0 as unknown as WebSocket, JSON.stringify({ type: "play_card", cardId: 123 }), t0 + 15);
    expect(s0.last<RoomServerMessage>()).toMatchObject({ type: "error", code: "INVALID_CARD" });

    await room.handleMessage(s0 as unknown as WebSocket, JSON.stringify({ type: "leave_table" }), t0 + 20);
    const afterLeave = lastSnapshot(s1);
    expect(afterLeave.seats[0]).toBeNull();
    expect(afterLeave.hostProfileId).toBe("u1");
  });

  it("re-registers active_ranked on rematch and retries failed D1 settlement before releasing lock", async () => {
    const realDb = createTestD1();
    const p1 = await createGuestProfile(realDb, { nickname: "A" });
    const p2 = await createGuestProfile(realDb, { nickname: "B" });

    const mmCalls: Array<{ path: string; body: unknown }> = [];
    let failDb = true;
    const flakyDb = {
      prepare: (sql: string) => realDb.prepare(sql),
      batch: async (stmts: D1PreparedStatement[]) => {
        if (failDb) throw new Error("Transient D1 failure");
        return realDb.batch(stmts);
      }
    } as unknown as D1Database;

    const state = new FakeDoState();
    const env = {
      DB: flakyDb,
      MATCHMAKER: {
        idFromName: (name: string) => name,
        get: () => ({
          fetch: async (input: string | Request, init?: RequestInit) => {
            const url = typeof input === "string" ? input : input.url;
            const body = init?.body ? JSON.parse(String(init.body)) : null;
            mmCalls.push({ path: url, body });
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
          }
        })
      }
    } as unknown as Env;
    const room = new GameRoomDO(state as unknown as DurableObjectState, env);
    const t0 = Date.UTC(2026, 11, 29, 12, 0, 0);

    await room.initRanked(
      "RETRY1",
      [
        { profileId: p1.profile.id, nickname: "A", avatar: "coin", elo: 1000 },
        { profileId: p2.profile.id, nickname: "B", avatar: "cup", elo: 1000 }
      ],
      t0
    );
    const s1 = new FakeSocket();
    const s2 = new FakeSocket();
    await room.connectSocket(s1 as unknown as WebSocket, { profileId: p1.profile.id, nickname: "A", avatar: "coin", elo: 1000 });
    await room.connectSocket(s2 as unknown as WebSocket, { profileId: p2.profile.id, nickname: "B", avatar: "cup", elo: 1000 });

    await room.handleMessage(s1 as unknown as WebSocket, JSON.stringify({ type: "leave_table" }), t0 + 10);
    expect(mmCalls.filter((c) => c.path.includes("ranked-finished"))).toHaveLength(0);

    await room.handleMessage(s1 as unknown as WebSocket, JSON.stringify({ type: "request_rematch" }), t0 + 20);
    await room.handleMessage(s2 as unknown as WebSocket, JSON.stringify({ type: "request_rematch" }), t0 + 30);
    expect(lastSnapshot(s2).status).toBe("finished");
    expect(mmCalls.filter((c) => c.path.includes("start-rematch"))).toHaveLength(0);
    expect(s2.last<RoomServerMessage>()).toMatchObject({ type: "error", code: "SETTLEMENT_PENDING" });

    failDb = false;
    await room.runTick(t0 + 6_000);
    expect(mmCalls.filter((c) => c.path.includes("ranked-finished"))).toHaveLength(1);
    expect(lastSnapshot(s2).eloChanges?.[p2.profile.id].deltaAllTime).toBeGreaterThan(0);

    await room.handleMessage(s1 as unknown as WebSocket, JSON.stringify({ type: "request_rematch" }), t0 + 7_000);
    await room.handleMessage(s2 as unknown as WebSocket, JSON.stringify({ type: "request_rematch" }), t0 + 7_100);
    expect(mmCalls.filter((c) => c.path.includes("start-rematch"))).toHaveLength(1);
  });

  it("schedules cleanup when all players leave a private match mid-hand", async () => {
    const db = createTestD1();
    const { state, room } = makeRoom(db);
    const t0 = 9_000_000;
    await room.initPrivate("EMPTY1", { profileId: "u0", nickname: "Host", avatar: "moka", elo: 1000 }, t0);
    const s0 = new FakeSocket();
    const s1 = new FakeSocket();
    await room.connectSocket(s0 as unknown as WebSocket, { profileId: "u0", nickname: "Host", avatar: "moka", elo: 1000 });
    await room.connectSocket(s1 as unknown as WebSocket, { profileId: "u1", nickname: "Guest", avatar: "coin", elo: 1000 });
    await room.handleMessage(s0 as unknown as WebSocket, JSON.stringify({ type: "start_game" }), t0 + 10);

    await room.handleMessage(s0 as unknown as WebSocket, JSON.stringify({ type: "leave_table" }), t0 + 20);
    await room.handleMessage(s1 as unknown as WebSocket, JSON.stringify({ type: "leave_table" }), t0 + 30);

    expect(state.alarmAt).not.toBeNull();
    await room.runTick(t0 + 30 + 60 * 60 * 1000);
    const rows = state.storage.sql.exec("SELECT data FROM room_state WHERE id = 1").toArray();
    expect(rows).toHaveLength(0);
  });

  it("decodes percent-encoded non-ASCII nicknames cleanly in WebSocket upgrades", async () => {
    const db = createTestD1();
    const { room } = makeRoom(db);
    await room.initPrivate("UTF801", { profileId: "u0", nickname: "Marco ☕", avatar: "moka", elo: 1000 }, 1000);
    const originalPair = (globalThis as { WebSocketPair?: unknown }).WebSocketPair;
    const serverSock = new FakeSocket();
    const clientSock = new FakeSocket();
    (globalThis as { WebSocketPair?: unknown }).WebSocketPair = class {
      0 = clientSock;
      1 = serverSock;
    };
    const originalResponse = globalThis.Response;
    try {
      const req = new Request("https://room.internal/ws/room/UTF801", {
        headers: {
          Upgrade: "websocket",
          "x-profile-id": "u0",
          "x-nickname": encodeURIComponent("Marco ☕"),
          "x-avatar": "moka",
          "x-elo": "1000"
        }
      });
      await expect(room.fetch(req)).rejects.toThrow();
      const snap = lastSnapshot(serverSock);
      expect(snap.seats[0]?.nickname).toBe("Marco ☕");
    } finally {
      (globalThis as { WebSocketPair?: unknown }).WebSocketPair = originalPair;
      globalThis.Response = originalResponse;
    }
  });
});
