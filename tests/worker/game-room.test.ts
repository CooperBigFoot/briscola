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
});
