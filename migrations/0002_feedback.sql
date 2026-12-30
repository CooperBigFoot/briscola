CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  contact TEXT,
  profile_id TEXT,
  nickname TEXT,
  ip_hash TEXT NOT NULL,
  context_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_feedback_created
  ON feedback (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_feedback_ip_created
  ON feedback (ip_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_feedback_profile_created
  ON feedback (profile_id, created_at DESC)
  WHERE profile_id IS NOT NULL;
