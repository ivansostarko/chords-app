CREATE TABLE accounts (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE user_favorites (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  post_id    INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (account_id, post_id)
);

CREATE TABLE user_collections (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (account_id, name)
);

CREATE TABLE user_collection_songs (
  collection_id INTEGER NOT NULL REFERENCES user_collections(id) ON DELETE CASCADE,
  post_id       INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (collection_id, post_id)
);

CREATE TABLE user_setlists (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE user_setlist_songs (
  setlist_id INTEGER NOT NULL REFERENCES user_setlists(id) ON DELETE CASCADE,
  post_id    INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL DEFAULT 0,
  transpose  INTEGER NOT NULL DEFAULT 0 CHECK (transpose BETWEEN -11 AND 11),
  notes      TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (setlist_id, post_id)
);

CREATE TABLE practice_sessions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id      TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  post_id         INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds BETWEEN 1 AND 86400),
  bpm             INTEGER CHECK (bpm BETWEEN 20 AND 400),
  practiced_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE user_rhythm_patterns (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  pattern    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (account_id, name)
);

CREATE INDEX idx_user_favorites_account ON user_favorites(account_id, created_at DESC);
CREATE INDEX idx_user_collections_account ON user_collections(account_id, created_at DESC);
CREATE INDEX idx_user_setlists_account ON user_setlists(account_id, created_at DESC);
CREATE INDEX idx_practice_sessions_account_date ON practice_sessions(account_id, practiced_at DESC);
