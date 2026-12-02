CREATE TABLE song_ratings (
  post_id    INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  voter_id   TEXT    NOT NULL,
  rating     INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (post_id, voter_id)
);

CREATE TABLE song_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  nickname   TEXT    NOT NULL,
  content    TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_song_comments_post_created ON song_comments (post_id, created_at DESC);

CREATE TABLE feedback_rate_limits (
  ip_hash     TEXT    NOT NULL,
  action      TEXT    NOT NULL CHECK (action IN ('rating', 'comment')),
  window_start INTEGER NOT NULL,
  count       INTEGER NOT NULL,
  PRIMARY KEY (ip_hash, action, window_start)
);
