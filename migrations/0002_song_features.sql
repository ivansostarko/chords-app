ALTER TABLE posts ADD COLUMN album_art_key TEXT NOT NULL DEFAULT '';

CREATE VIRTUAL TABLE posts_fts USING fts5(
  title,
  artist,
  tags,
  content,
  content='posts',
  content_rowid='id'
);

INSERT INTO posts_fts(posts_fts) VALUES ('rebuild');

CREATE TRIGGER posts_fts_insert AFTER INSERT ON posts BEGIN
  INSERT INTO posts_fts(rowid, title, artist, tags, content)
  VALUES (new.id, new.title, new.artist, new.tags, new.content);
END;

CREATE TRIGGER posts_fts_delete AFTER DELETE ON posts BEGIN
  INSERT INTO posts_fts(posts_fts, rowid, title, artist, tags, content)
  VALUES ('delete', old.id, old.title, old.artist, old.tags, old.content);
END;

CREATE TRIGGER posts_fts_update AFTER UPDATE OF title, artist, tags, content ON posts BEGIN
  INSERT INTO posts_fts(posts_fts, rowid, title, artist, tags, content)
  VALUES ('delete', old.id, old.title, old.artist, old.tags, old.content);
  INSERT INTO posts_fts(rowid, title, artist, tags, content)
  VALUES (new.id, new.title, new.artist, new.tags, new.content);
END;

CREATE TABLE setlists (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  is_public   INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0, 1)),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE setlist_items (
  setlist_id INTEGER NOT NULL REFERENCES setlists(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL CHECK (position >= 0),
  post_id    INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  PRIMARY KEY (setlist_id, position)
);

CREATE INDEX idx_setlist_items_post ON setlist_items(post_id);

CREATE TABLE post_revisions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  snapshot   TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_post_revisions_post_created ON post_revisions(post_id, created_at DESC);
