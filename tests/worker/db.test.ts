import { describe, expect, it } from "vitest";
import {
  createGuestProfile,
  getLeaderboard,
  getProfileByToken,
  recordRankedMatchAndUpdateElo,
  transferProfileByCode,
  updateProfile
} from "../../src/worker/db";
import { createTestD1 } from "./test-harness";

describe("D1 profile, transfer code, Elo, and leaderboard", () => {
  it("creates a guest profile, authenticates by token, and updates nickname and avatar", async () => {
    const db = createTestD1();
    const created = await createGuestProfile(db, { nickname: "Marco", avatar: "coin" });
    expect(created.profile.nickname).toBe("Marco");
    expect(created.profile.avatar).toBe("coin");
    expect(created.profile.eloAllTime).toBe(1000);
    expect(created.profile.transferCode).toMatch(/^BRIS-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const loaded = await getProfileByToken(db, created.token);
    expect(loaded?.id).toBe(created.profile.id);
    expect(await getProfileByToken(db, "invalid-token")).toBeNull();

    const updated = await updateProfile(db, created.profile.id, {
      nickname: "Marco Roma",
      avatar: "sun"
    });
    expect(updated?.nickname).toBe("Marco Roma");
    expect(updated?.avatar).toBe("sun");
    expect(await updateProfile(db, created.profile.id, { nickname: "x" })).toBeNull();
  });

  it("transfers profile by code, revokes prior token, and rotates transfer code", async () => {
    const db = createTestD1();
    const original = await createGuestProfile(db, { nickname: "Giulia" });
    const oldCode = original.profile.transferCode!;

    const transferred = await transferProfileByCode(db, oldCode.toLowerCase());
    expect(transferred).not.toBeNull();
    expect(transferred!.profile.id).toBe(original.profile.id);
    expect(transferred!.profile.nickname).toBe("Giulia");
    expect(transferred!.token).not.toBe(original.token);
    expect(transferred!.profile.transferCode).not.toBe(oldCode);

    expect(await getProfileByToken(db, original.token)).toBeNull();
    expect(await getProfileByToken(db, transferred!.token)).not.toBeNull();
    expect(await transferProfileByCode(db, oldCode)).toBeNull();
  });

  it("updates All-Time and Weekly Elo with repeat-opponent dampening and 3-match leaderboard floor", async () => {
    const db = createTestD1();
    const p1 = await createGuestProfile(db, { nickname: "Anna" });
    const p2 = await createGuestProfile(db, { nickname: "Luca" });
    const t0 = Date.UTC(2026, 11, 29, 12, 0, 0);

    const deltas: number[] = [];
    for (let i = 0; i < 3; i++) {
      const report = await recordRankedMatchAndUpdateElo(db, {
        roomCode: `RM${i}`,
        playerAId: p1.profile.id,
        playerBId: p2.profile.id,
        scoreA: 72,
        scoreB: 48,
        winnerId: p1.profile.id,
        reason: "completed",
        now: t0 + i * 60_000
      });
      deltas.push(report[p1.profile.id].deltaAllTime);
    }

    expect(deltas[2]).toBeLessThan(deltas[0]);

    const weeklyAfter3 = await getLeaderboard(db, "weekly", p1.profile.id, 50, t0 + 180_000);
    expect(weeklyAfter3.entries).toHaveLength(2);
    expect(weeklyAfter3.entries[0].profileId).toBe(p1.profile.id);
    expect(weeklyAfter3.me?.qualified).toBe(true);
    expect(weeklyAfter3.me?.rank).toBe(1);

    const nextMonday = Date.UTC(2027, 0, 4, 0, 5, 0);
    const weeklyReset = await getLeaderboard(db, "weekly", p1.profile.id, 50, nextMonday);
    expect(weeklyReset.entries).toHaveLength(0);
    expect(weeklyReset.me?.qualified).toBe(false);
    expect(weeklyReset.me?.matches).toBe(0);
    expect(weeklyReset.me?.elo).toBe(1000);

    const allTimeAfterReset = await getLeaderboard(db, "all-time", p1.profile.id, 50, nextMonday);
    expect(allTimeAfterReset.entries).toHaveLength(2);
    expect(allTimeAfterReset.me?.qualified).toBe(true);
  });

  it("surfaces unqualified player progress on leaderboards", async () => {
    const db = createTestD1();
    const p1 = await createGuestProfile(db, { nickname: "Paolo" });
    const p2 = await createGuestProfile(db, { nickname: "Sofia" });
    const now = Date.UTC(2026, 11, 29, 12, 0, 0);

    await recordRankedMatchAndUpdateElo(db, {
      roomCode: "ONE",
      playerAId: p1.profile.id,
      playerBId: p2.profile.id,
      scoreA: 60,
      scoreB: 60,
      winnerId: null,
      reason: "completed",
      now
    });

    const board = await getLeaderboard(db, "all-time", p1.profile.id, 50, now);
    expect(board.entries).toHaveLength(0);
    expect(board.me?.qualified).toBe(false);
    expect(board.me?.matches).toBe(1);
    expect(board.me?.draws).toBe(1);
    expect(board.me?.rank).toBeNull();
  });
});
