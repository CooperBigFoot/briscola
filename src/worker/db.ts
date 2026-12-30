import {
  DEFAULT_ELO,
  LEADERBOARD_MIN_MATCHES,
  REPEAT_OPPONENT_WINDOW_MS,
  calculateEloDelta,
  getNextWeekResetUtc,
  getWeekKeyUtc
} from "../shared/elo";
import {
  FEEDBACK_RATE_LIMIT_PER_HOUR,
  FEEDBACK_RATE_LIMIT_WINDOW_MS,
  type FeedbackCategory,
  type FeedbackContext
} from "../shared/feedback";
import {
  AVATAR_IDS,
  isValidAvatar,
  sanitizeNickname,
  type AvatarId,
  type EloChangeReport,
  type LeaderboardEntry,
  type LeaderboardResponse,
  type ProfileSummary
} from "../shared/protocol";

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

const GUEST_NAMES = [
  "Espresso",
  "Moka",
  "Tazzina",
  "Biscotto",
  "Brioche",
  "Briscolino",
  "Volta",
  "Asso",
  "Fante",
  "Cavallo"
];

interface ProfileRow {
  id: string;
  token_hash: string;
  transfer_code: string;
  nickname: string;
  avatar: string;
  elo_all_time: number;
  wins_all_time: number;
  draws_all_time: number;
  losses_all_time: number;
  matches_all_time: number;
  elo_weekly: number | null;
  wins_weekly: number | null;
  draws_weekly: number | null;
  losses_weekly: number | null;
  matches_weekly: number | null;
}

function randomChars(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

export function generateRoomCode(): string {
  return randomChars(6);
}

export function generateTransferCode(): string {
  return `BRIS-${randomChars(4)}-${randomChars(4)}`;
}

export function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  const arr = new Uint8Array(digest);
  let hex = "";
  for (const b of arr) hex += b.toString(16).padStart(2, "0");
  return hex;
}

function randomGuestNickname(): string {
  const bytes = new Uint8Array(2);
  crypto.getRandomValues(bytes);
  const base = GUEST_NAMES[bytes[0] % GUEST_NAMES.length];
  const suffix = 10 + (bytes[1] % 90);
  return `${base}${suffix}`;
}

function randomAvatar(): AvatarId {
  const bytes = new Uint8Array(1);
  crypto.getRandomValues(bytes);
  return AVATAR_IDS[bytes[0] % AVATAR_IDS.length];
}

function mapProfile(row: ProfileRow, includeTransferCode: boolean): ProfileSummary {
  const summary: ProfileSummary = {
    id: row.id,
    nickname: row.nickname,
    avatar: isValidAvatar(row.avatar) ? row.avatar : "moka",
    eloAllTime: row.elo_all_time,
    winsAllTime: row.wins_all_time,
    drawsAllTime: row.draws_all_time,
    lossesAllTime: row.losses_all_time,
    matchesAllTime: row.matches_all_time,
    eloWeekly: row.elo_weekly ?? DEFAULT_ELO,
    winsWeekly: row.wins_weekly ?? 0,
    drawsWeekly: row.draws_weekly ?? 0,
    lossesWeekly: row.losses_weekly ?? 0,
    matchesWeekly: row.matches_weekly ?? 0
  };
  if (includeTransferCode) {
    summary.transferCode = row.transfer_code;
  }
  return summary;
}

async function fetchProfileRowById(
  db: D1Database,
  profileId: string,
  weekKey: string
): Promise<ProfileRow | null> {
  return db
    .prepare(
      `SELECT p.*, w.elo AS elo_weekly, w.wins AS wins_weekly, w.draws AS draws_weekly,
              w.losses AS losses_weekly, w.matches AS matches_weekly
       FROM profiles p
       LEFT JOIN weekly_ratings w ON w.profile_id = p.id AND w.week_key = ?
       WHERE p.id = ?`
    )
    .bind(weekKey, profileId)
    .first<ProfileRow>();
}

export async function createGuestProfile(
  db: D1Database,
  options: { nickname?: string; avatar?: AvatarId; now?: number } = {}
): Promise<{ token: string; profile: ProfileSummary }> {
  const now = options.now ?? Date.now();
  const weekKey = getWeekKeyUtc(now);
  const id = crypto.randomUUID();
  const token = generateToken();
  const tokenHash = await sha256Hex(token);
  const nickname =
    (options.nickname ? sanitizeNickname(options.nickname) : null) ?? randomGuestNickname();
  const avatar: AvatarId =
    options.avatar && isValidAvatar(options.avatar) ? options.avatar : randomAvatar();

  for (let attempt = 0; attempt < 5; attempt++) {
    const transferCode = generateTransferCode();
    try {
      await db
        .prepare(
          `INSERT INTO profiles (
            id, token_hash, transfer_code, nickname, avatar,
            elo_all_time, wins_all_time, draws_all_time, losses_all_time, matches_all_time,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?)`
        )
        .bind(id, tokenHash, transferCode, nickname, avatar, DEFAULT_ELO, now, now)
        .run();
      const row = await fetchProfileRowById(db, id, weekKey);
      if (!row) throw new Error("Profile insert failed");
      return { token, profile: mapProfile(row, true) };
    } catch (err) {
      if (attempt === 4) throw err;
    }
  }
  throw new Error("Could not allocate unique transfer code");
}

export async function getProfileByToken(
  db: D1Database,
  token: string | null | undefined,
  now = Date.now()
): Promise<ProfileSummary | null> {
  if (!token || token.length < 16) return null;
  const tokenHash = await sha256Hex(token);
  const weekKey = getWeekKeyUtc(now);
  const row = await db
    .prepare(
      `SELECT p.*, w.elo AS elo_weekly, w.wins AS wins_weekly, w.draws AS draws_weekly,
              w.losses AS losses_weekly, w.matches AS matches_weekly
       FROM profiles p
       LEFT JOIN weekly_ratings w ON w.profile_id = p.id AND w.week_key = ?
       WHERE p.token_hash = ?`
    )
    .bind(weekKey, tokenHash)
    .first<ProfileRow>();
  if (!row) return null;
  return mapProfile(row, true);
}

export async function updateProfile(
  db: D1Database,
  profileId: string,
  patch: { nickname?: string; avatar?: string },
  now = Date.now()
): Promise<ProfileSummary | null> {
  const weekKey = getWeekKeyUtc(now);
  const existing = await fetchProfileRowById(db, profileId, weekKey);
  if (!existing) return null;

  let nextNickname = existing.nickname;
  if (patch.nickname !== undefined) {
    const clean = sanitizeNickname(patch.nickname);
    if (!clean) return null;
    nextNickname = clean;
  }

  let nextAvatar = existing.avatar;
  if (patch.avatar !== undefined) {
    if (!isValidAvatar(patch.avatar)) return null;
    nextAvatar = patch.avatar;
  }

  await db
    .prepare(`UPDATE profiles SET nickname = ?, avatar = ?, updated_at = ? WHERE id = ?`)
    .bind(nextNickname, nextAvatar, now, profileId)
    .run();
  const updated = await fetchProfileRowById(db, profileId, weekKey);
  return updated ? mapProfile(updated, true) : null;
}

export async function transferProfileByCode(
  db: D1Database,
  rawCode: string,
  now = Date.now()
): Promise<{ token: string; profile: ProfileSummary } | null> {
  const code = rawCode.trim().toUpperCase();
  if (!/^BRIS-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) return null;

  const existing = await db
    .prepare(`SELECT id FROM profiles WHERE transfer_code = ?`)
    .bind(code)
    .first<{ id: string }>();
  if (!existing) return null;

  const newToken = generateToken();
  const newTokenHash = await sha256Hex(newToken);
  const weekKey = getWeekKeyUtc(now);

  for (let attempt = 0; attempt < 5; attempt++) {
    const newCode = generateTransferCode();
    if (newCode === code) continue;
    try {
      const result = await db
        .prepare(
          `UPDATE profiles
           SET token_hash = ?, transfer_code = ?, updated_at = ?
           WHERE id = ? AND transfer_code = ?`
        )
        .bind(newTokenHash, newCode, now, existing.id, code)
        .run();
      if ((result.meta?.changes ?? 0) === 0) return null;
      const updated = await fetchProfileRowById(db, existing.id, weekKey);
      if (!updated) return null;
      return { token: newToken, profile: mapProfile(updated, true) };
    } catch (err) {
      if (attempt === 4) throw err;
    }
  }
  return null;
}

export interface RecordMatchInput {
  roomCode: string;
  playerAId: string;
  playerBId: string;
  scoreA: number;
  scoreB: number;
  winnerId: string | null;
  reason: "completed" | "forfeit";
  now?: number;
}

export async function recordRankedMatchAndUpdateElo(
  db: D1Database,
  input: RecordMatchInput
): Promise<Record<string, EloChangeReport>> {
  const now = input.now ?? Date.now();
  const weekKey = getWeekKeyUtc(now);

  const [rowA, rowB] = await Promise.all([
    fetchProfileRowById(db, input.playerAId, weekKey),
    fetchProfileRowById(db, input.playerBId, weekKey)
  ]);
  if (!rowA || !rowB) {
    throw new Error("Cannot record ranked match for missing profile");
  }

  const windowStart = now - REPEAT_OPPONENT_WINDOW_MS;
  const recentPair = await db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM ranked_matches
       WHERE created_at >= ?
         AND ((player_a_id = ? AND player_b_id = ?) OR (player_a_id = ? AND player_b_id = ?))`
    )
    .bind(windowStart, input.playerAId, input.playerBId, input.playerBId, input.playerAId)
    .first<{ cnt: number }>();
  const priorMatches = Number(recentPair?.cnt ?? 0);

  const scoreA: 0 | 0.5 | 1 =
    input.winnerId === input.playerAId ? 1 : input.winnerId === input.playerBId ? 0 : 0.5;
  const scoreB: 0 | 0.5 | 1 = scoreA === 1 ? 0 : scoreA === 0 ? 1 : 0.5;

  const deltaAllA = calculateEloDelta(
    rowA.elo_all_time,
    rowB.elo_all_time,
    scoreA,
    rowA.matches_all_time,
    priorMatches
  );
  const deltaAllB = calculateEloDelta(
    rowB.elo_all_time,
    rowA.elo_all_time,
    scoreB,
    rowB.matches_all_time,
    priorMatches
  );

  const oldWeekEloA = rowA.elo_weekly ?? DEFAULT_ELO;
  const oldWeekEloB = rowB.elo_weekly ?? DEFAULT_ELO;
  const oldWeekMatchesA = rowA.matches_weekly ?? 0;
  const oldWeekMatchesB = rowB.matches_weekly ?? 0;

  const deltaWeekA = calculateEloDelta(
    oldWeekEloA,
    oldWeekEloB,
    scoreA,
    oldWeekMatchesA,
    priorMatches
  );
  const deltaWeekB = calculateEloDelta(
    oldWeekEloB,
    oldWeekEloA,
    scoreB,
    oldWeekMatchesB,
    priorMatches
  );

  const newAllA = Math.max(100, rowA.elo_all_time + deltaAllA);
  const newAllB = Math.max(100, rowB.elo_all_time + deltaAllB);
  const newWeekA = Math.max(100, oldWeekEloA + deltaWeekA);
  const newWeekB = Math.max(100, oldWeekEloB + deltaWeekB);

  const matchId = crypto.randomUUID();
  const winA = scoreA === 1 ? 1 : 0;
  const drawA = scoreA === 0.5 ? 1 : 0;
  const lossA = scoreA === 0 ? 1 : 0;
  const winB = scoreB === 1 ? 1 : 0;
  const drawB = scoreB === 0.5 ? 1 : 0;
  const lossB = scoreB === 0 ? 1 : 0;

  await db.batch([
    db
      .prepare(
        `INSERT INTO ranked_matches (
          id, room_code, week_key, player_a_id, player_b_id, score_a, score_b,
          winner_id, reason, player_a_elo_before, player_a_elo_after,
          player_b_elo_before, player_b_elo_after, player_a_weekly_delta,
          player_b_weekly_delta, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        matchId,
        input.roomCode,
        weekKey,
        input.playerAId,
        input.playerBId,
        input.scoreA,
        input.scoreB,
        input.winnerId,
        input.reason,
        rowA.elo_all_time,
        newAllA,
        rowB.elo_all_time,
        newAllB,
        newWeekA - oldWeekEloA,
        newWeekB - oldWeekEloB,
        now
      ),
    db
      .prepare(
        `UPDATE profiles SET
          elo_all_time = ?,
          wins_all_time = wins_all_time + ?,
          draws_all_time = draws_all_time + ?,
          losses_all_time = losses_all_time + ?,
          matches_all_time = matches_all_time + 1,
          updated_at = ?
         WHERE id = ?`
      )
      .bind(newAllA, winA, drawA, lossA, now, input.playerAId),
    db
      .prepare(
        `UPDATE profiles SET
          elo_all_time = ?,
          wins_all_time = wins_all_time + ?,
          draws_all_time = draws_all_time + ?,
          losses_all_time = losses_all_time + ?,
          matches_all_time = matches_all_time + 1,
          updated_at = ?
         WHERE id = ?`
      )
      .bind(newAllB, winB, drawB, lossB, now, input.playerBId),
    db
      .prepare(
        `INSERT INTO weekly_ratings (profile_id, week_key, elo, wins, draws, losses, matches, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT (profile_id, week_key) DO UPDATE SET
           elo = excluded.elo,
           wins = weekly_ratings.wins + excluded.wins,
           draws = weekly_ratings.draws + excluded.draws,
           losses = weekly_ratings.losses + excluded.losses,
           matches = weekly_ratings.matches + 1,
           updated_at = excluded.updated_at`
      )
      .bind(input.playerAId, weekKey, newWeekA, winA, drawA, lossA, now),
    db
      .prepare(
        `INSERT INTO weekly_ratings (profile_id, week_key, elo, wins, draws, losses, matches, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT (profile_id, week_key) DO UPDATE SET
           elo = excluded.elo,
           wins = weekly_ratings.wins + excluded.wins,
           draws = weekly_ratings.draws + excluded.draws,
           losses = weekly_ratings.losses + excluded.losses,
           matches = weekly_ratings.matches + 1,
           updated_at = excluded.updated_at`
      )
      .bind(input.playerBId, weekKey, newWeekB, winB, drawB, lossB, now)
  ]);

  return {
    [input.playerAId]: {
      oldAllTime: rowA.elo_all_time,
      newAllTime: newAllA,
      deltaAllTime: newAllA - rowA.elo_all_time,
      oldWeekly: oldWeekEloA,
      newWeekly: newWeekA,
      deltaWeekly: newWeekA - oldWeekEloA
    },
    [input.playerBId]: {
      oldAllTime: rowB.elo_all_time,
      newAllTime: newAllB,
      deltaAllTime: newAllB - rowB.elo_all_time,
      oldWeekly: oldWeekEloB,
      newWeekly: newWeekB,
      deltaWeekly: newWeekB - oldWeekEloB
    }
  };
}

interface RawLeaderboardRow {
  profile_id: string;
  nickname: string;
  avatar: string;
  elo: number;
  wins: number;
  draws: number;
  losses: number;
  matches: number;
}

export async function getLeaderboard(
  db: D1Database,
  scope: "weekly" | "all-time",
  profileId?: string | null,
  limit = 50,
  now = Date.now()
): Promise<LeaderboardResponse> {
  const weekKey = getWeekKeyUtc(now);
  const nextResetUtc = getNextWeekResetUtc(now);

  const query =
    scope === "all-time"
      ? db
          .prepare(
            `SELECT id AS profile_id, nickname, avatar, elo_all_time AS elo,
                    wins_all_time AS wins, draws_all_time AS draws,
                    losses_all_time AS losses, matches_all_time AS matches
             FROM profiles
             WHERE matches_all_time >= ?
             ORDER BY elo_all_time DESC, matches_all_time DESC, id ASC
             LIMIT ?`
          )
          .bind(LEADERBOARD_MIN_MATCHES, limit)
      : db
          .prepare(
            `SELECT p.id AS profile_id, p.nickname, p.avatar, w.elo, w.wins,
                    w.draws, w.losses, w.matches
             FROM weekly_ratings w
             JOIN profiles p ON p.id = w.profile_id
             WHERE w.week_key = ? AND w.matches >= ?
             ORDER BY w.elo DESC, w.matches DESC, p.id ASC
             LIMIT ?`
          )
          .bind(weekKey, LEADERBOARD_MIN_MATCHES, limit);

  const { results } = await query.all<RawLeaderboardRow>();
  const entries: LeaderboardEntry[] = (results ?? []).map((row, idx) => ({
    rank: idx + 1,
    profileId: row.profile_id,
    nickname: row.nickname,
    avatar: isValidAvatar(row.avatar) ? row.avatar : "moka",
    elo: row.elo,
    wins: row.wins,
    draws: row.draws,
    losses: row.losses,
    matches: row.matches
  }));

  let me: LeaderboardResponse["me"] = null;
  if (profileId) {
    const profileRow = await fetchProfileRowById(db, profileId, weekKey);
    if (profileRow) {
      const elo = scope === "all-time" ? profileRow.elo_all_time : (profileRow.elo_weekly ?? DEFAULT_ELO);
      const wins = scope === "all-time" ? profileRow.wins_all_time : (profileRow.wins_weekly ?? 0);
      const draws = scope === "all-time" ? profileRow.draws_all_time : (profileRow.draws_weekly ?? 0);
      const losses = scope === "all-time" ? profileRow.losses_all_time : (profileRow.losses_weekly ?? 0);
      const matches = scope === "all-time" ? profileRow.matches_all_time : (profileRow.matches_weekly ?? 0);
      const qualified = matches >= LEADERBOARD_MIN_MATCHES;
      let rank: number | null = null;
      if (qualified) {
        const rankRow =
          scope === "all-time"
            ? await db
                .prepare(
                  `SELECT COUNT(*) AS ahead FROM profiles
                   WHERE matches_all_time >= ?
                     AND (elo_all_time > ?
                       OR (elo_all_time = ? AND matches_all_time > ?)
                       OR (elo_all_time = ? AND matches_all_time = ? AND id < ?))`
                )
                .bind(LEADERBOARD_MIN_MATCHES, elo, elo, matches, elo, matches, profileId)
                .first<{ ahead: number }>()
            : await db
                .prepare(
                  `SELECT COUNT(*) AS ahead FROM weekly_ratings
                   WHERE week_key = ? AND matches >= ?
                     AND (elo > ?
                       OR (elo = ? AND matches > ?)
                       OR (elo = ? AND matches = ? AND profile_id < ?))`
                )
                .bind(weekKey, LEADERBOARD_MIN_MATCHES, elo, elo, matches, elo, matches, profileId)
                .first<{ ahead: number }>();
        rank = Number(rankRow?.ahead ?? 0) + 1;
      }
      me = {
        profileId: profileRow.id,
        nickname: profileRow.nickname,
        avatar: isValidAvatar(profileRow.avatar) ? profileRow.avatar : "moka",
        elo,
        wins,
        draws,
        losses,
        matches,
        rank,
        qualified
      };
    }
  }

  return {
    scope,
    weekKey,
    nextResetUtc,
    minMatches: LEADERBOARD_MIN_MATCHES,
    entries,
    me
  };
}

export interface SubmitFeedbackInput {
  category: FeedbackCategory;
  message: string;
  contact: string | null;
  profileId: string | null;
  nickname: string | null;
  ipHash: string;
  context: FeedbackContext;
  now?: number;
}

export type SubmitFeedbackResult =
  | { ok: true; id: string }
  | { ok: false; reason: "rate_limited" };

export async function submitFeedback(
  db: D1Database,
  input: SubmitFeedbackInput
): Promise<SubmitFeedbackResult> {
  const now = input.now ?? Date.now();
  const windowStart = now - FEEDBACK_RATE_LIMIT_WINDOW_MS;
  const id = crypto.randomUUID();
  const contextJson = JSON.stringify(input.context);

  const result = input.profileId
    ? await db
        .prepare(
          `INSERT INTO feedback (
            id, category, message, contact, profile_id, nickname, ip_hash, context_json, created_at
          )
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE (SELECT COUNT(*) FROM feedback WHERE ip_hash = ? AND created_at >= ?) < ?
            AND (SELECT COUNT(*) FROM feedback WHERE profile_id = ? AND created_at >= ?) < ?`
        )
        .bind(
          id,
          input.category,
          input.message,
          input.contact,
          input.profileId,
          input.nickname,
          input.ipHash,
          contextJson,
          now,
          input.ipHash,
          windowStart,
          FEEDBACK_RATE_LIMIT_PER_HOUR,
          input.profileId,
          windowStart,
          FEEDBACK_RATE_LIMIT_PER_HOUR
        )
        .run()
    : await db
        .prepare(
          `INSERT INTO feedback (
            id, category, message, contact, profile_id, nickname, ip_hash, context_json, created_at
          )
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE (SELECT COUNT(*) FROM feedback WHERE ip_hash = ? AND created_at >= ?) < ?`
        )
        .bind(
          id,
          input.category,
          input.message,
          input.contact,
          null,
          input.nickname,
          input.ipHash,
          contextJson,
          now,
          input.ipHash,
          windowStart,
          FEEDBACK_RATE_LIMIT_PER_HOUR
        )
        .run();

  if ((result.meta?.changes ?? 0) === 0) {
    return { ok: false, reason: "rate_limited" };
  }

  return { ok: true, id };
}
