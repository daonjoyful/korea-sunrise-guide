CREATE TABLE IF NOT EXISTS sunrise_admin_users (
  username TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sunrise_admin_sessions (
  token TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sunrise_site_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sunrise_analytics_hits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  day_kst TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  path TEXT NOT NULL,
  title TEXT DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'direct',
  referrer TEXT DEFAULT '',
  device TEXT NOT NULL DEFAULT 'desktop',
  city TEXT DEFAULT '',
  event_type TEXT NOT NULL DEFAULT 'pageview',
  spot_id TEXT DEFAULT '',
  spot_name TEXT DEFAULT '',
  extra TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_sunrise_hits_ts ON sunrise_analytics_hits(ts);
CREATE INDEX IF NOT EXISTS idx_sunrise_hits_day ON sunrise_analytics_hits(day_kst);
CREATE INDEX IF NOT EXISTS idx_sunrise_hits_event ON sunrise_analytics_hits(event_type, ts);
CREATE INDEX IF NOT EXISTS idx_sunrise_sessions_exp ON sunrise_admin_sessions(expires_at);
