-- Brick online: one row of data per person, plus a daily backup for the last 30 days.
CREATE TABLE IF NOT EXISTS states (
  user TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS backups (
  user TEXT NOT NULL,
  day TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (user, day)
);
