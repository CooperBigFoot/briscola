export const DEFAULT_ELO = 1000;
export const LEADERBOARD_MIN_MATCHES = 3;
export const REPEAT_OPPONENT_WINDOW_MS = 30 * 60 * 1000;

export function getWeekKeyUtc(timestampMs: number): string {
  const date = new Date(timestampMs);
  const utcDay = date.getUTCDay();
  const daysSinceMonday = utcDay === 0 ? 6 : utcDay - 1;
  const monday = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - daysSinceMonday)
  );
  const year = monday.getUTCFullYear();
  const month = String(monday.getUTCMonth() + 1).padStart(2, "0");
  const day = String(monday.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getNextWeekResetUtc(timestampMs: number): number {
  const date = new Date(timestampMs);
  const utcDay = date.getUTCDay();
  const daysUntilNextMonday = utcDay === 0 ? 1 : 8 - utcDay;
  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + daysUntilNextMonday,
    0,
    0,
    0,
    0
  );
}

function getBaseKFactor(matchesPlayed: number): number {
  if (matchesPlayed < 10) return 32;
  if (matchesPlayed < 30) return 24;
  return 20;
}

function getRepeatDampeningFactor(recentSameOpponentMatches: number): number {
  if (recentSameOpponentMatches <= 1) return 1.0;
  if (recentSameOpponentMatches === 2) return 0.6;
  if (recentSameOpponentMatches === 3) return 0.35;
  return 0.15;
}

export function calculateEloDelta(
  ratingA: number,
  ratingB: number,
  scoreA: 0 | 0.5 | 1,
  matchesPlayedA: number,
  recentSameOpponentMatches = 0
): number {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  const k = getBaseKFactor(matchesPlayedA) * getRepeatDampeningFactor(recentSameOpponentMatches);
  const raw = Math.round(k * (scoreA - expectedA));
  if (scoreA === 1 && raw < 1) return 1;
  if (scoreA === 0 && raw > -1) return -1;
  return raw;
}
