import { describe, expect, it } from "vitest";
import {
  LEADERBOARD_MIN_MATCHES,
  calculateEloDelta,
  getNextWeekResetUtc,
  getWeekKeyUtc
} from "../../src/shared/elo";

describe("weekly UTC key", () => {
  it("maps every day of the week to Monday 00:00 UTC", () => {
    const monday = Date.UTC(2026, 11, 28, 0, 0, 0);
    const wednesday = Date.UTC(2026, 11, 30, 22, 45, 0);
    const sunday = Date.UTC(2027, 0, 3, 23, 59, 59);
    expect(getWeekKeyUtc(monday)).toBe("2026-12-28");
    expect(getWeekKeyUtc(wednesday)).toBe("2026-12-28");
    expect(getWeekKeyUtc(sunday)).toBe("2026-12-28");
    const nextMonday = Date.UTC(2027, 0, 4, 0, 0, 0);
    expect(getWeekKeyUtc(nextMonday)).toBe("2027-01-04");
    expect(getNextWeekResetUtc(wednesday)).toBe(nextMonday);
  });
});

describe("elo calculation and anti-farming dampening", () => {
  it("enforces 3-match leaderboard floor", () => {
    expect(LEADERBOARD_MIN_MATCHES).toBe(3);
  });

  it("awards symmetric rating changes for equal players on first game", () => {
    const winDelta = calculateEloDelta(1000, 1000, 1, 0, 0);
    const lossDelta = calculateEloDelta(1000, 1000, 0, 0, 0);
    const drawDelta = calculateEloDelta(1000, 1000, 0.5, 0, 0);
    expect(winDelta).toBeGreaterThan(0);
    expect(lossDelta).toBe(-winDelta);
    expect(drawDelta).toBe(0);
  });

  it("dampens repeated rematches against the same opponent within short window", () => {
    const first = calculateEloDelta(1000, 1000, 1, 10, 0);
    const second = calculateEloDelta(1000, 1000, 1, 10, 1);
    const third = calculateEloDelta(1000, 1000, 1, 10, 2);
    const fifth = calculateEloDelta(1000, 1000, 1, 10, 4);
    expect(first).toBe(second);
    expect(third).toBeLessThan(first);
    expect(fifth).toBeLessThan(third);
    expect(fifth).toBeGreaterThanOrEqual(1);
  });

  it("awards more points for upsetting a higher-rated opponent", () => {
    const upset = calculateEloDelta(900, 1200, 1, 10, 0);
    const expected = calculateEloDelta(1200, 900, 1, 10, 0);
    expect(upset).toBeGreaterThan(expected);
  });
});
