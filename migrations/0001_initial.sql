CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  transfer_code TEXT NOT NULL UNIQUE,
  nickname TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT 'moka',
  elo_all_time INTEGER NOT NULL DEFAULT 1000,
  wins_all_time INTEGER NOT NULL DEFAULT 0,
  draws_all_time INTEGER NOT NULL DEFAULT 0,
  losses_all_time INTEGER NOT NULL DEFAULT 0,
  matches_all_time INTEGER NOT NULL DEFAULT 0,
  oauth_provider TEXT,
  oauth_subject TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_oauth
  ON profiles (oauth_provider, oauth_subject)
  WHERE oauth_provider IS NOT NULL AND oauth_subject IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_elo_leaderboard
  ON profiles (elo_all_time DESC, matches_all_time DESC, id ASC)
  WHERE matches_all_time >= 3;

CREATE TABLE IF NOT EXISTS weekly_ratings (
  profile_id TEXT NOT NULL,
  week_key TEXT NOT NULL,
  elo INTEGER NOT NULL DEFAULT 1000,
  wins INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  matches INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (profile_id, week_key),
  FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_weekly_ratings_leaderboard
  ON weekly_ratings (week_key, elo DESC, matches DESC, profile_id ASC)
  WHERE matches >= 3;

CREATE TABLE IF NOT EXISTS ranked_matches (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL,
  week_key TEXT NOT NULL,
  player_a_id TEXT NOT NULL,
  player_b_id TEXT NOT NULL,
  score_a INTEGER NOT NULL,
  score_b INTEGER NOT NULL,
  winner_id TEXT,
  reason TEXT NOT NULL,
  player_a_elo_before INTEGER NOT NULL,
  player_a_elo_after INTEGER NOT NULL,
  player_b_elo_before INTEGER NOT NULL,
  player_b_elo_after INTEGER NOT NULL,
  player_a_weekly_delta INTEGER NOT NULL,
  player_b_weekly_delta INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (player_a_id) REFERENCES profiles (id) ON DELETE CASCADE,
  FOREIGN KEY (player_b_id) REFERENCES profiles (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_ranked_matches_pair_time
  ON ranked_matches (player_a_id, player_b_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ranked_matches_pair_rev_time
  ON ranked_matches (player_b_id, player_a_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ranked_matches_created
  ON ranked_matches (created_at DESC);
