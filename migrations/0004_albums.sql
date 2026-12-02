CREATE TABLE artists (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO artists (name)
SELECT MIN(trim(artist))
FROM posts
WHERE trim(artist) != ''
GROUP BY lower(trim(artist));

CREATE TABLE albums (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  artist_id     INTEGER NOT NULL REFERENCES artists(id) ON DELETE RESTRICT,
  title         TEXT NOT NULL,
  slug          TEXT NOT NULL UNIQUE,
  description   TEXT NOT NULL DEFAULT '',
  release_year  INTEGER,
  cover_art_key TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

ALTER TABLE posts ADD COLUMN artist_id INTEGER REFERENCES artists(id) ON DELETE SET NULL;
ALTER TABLE posts ADD COLUMN album_id INTEGER REFERENCES albums(id) ON DELETE SET NULL;

UPDATE posts
SET artist_id = (
  SELECT a.id FROM artists a WHERE a.name = trim(posts.artist) COLLATE NOCASE
)
WHERE trim(artist) != '';

CREATE INDEX idx_posts_artist_id ON posts (artist_id);
CREATE INDEX idx_posts_album_id ON posts (album_id);
CREATE INDEX idx_albums_artist ON albums (artist_id, title COLLATE NOCASE);

CREATE TRIGGER posts_artist_legacy_insert
AFTER INSERT ON posts
WHEN NEW.artist_id IS NULL AND trim(NEW.artist) != ''
BEGIN
  INSERT INTO artists (name) VALUES (trim(NEW.artist)) ON CONFLICT(name) DO NOTHING;
  UPDATE posts
  SET artist_id = (SELECT id FROM artists WHERE name = trim(NEW.artist) COLLATE NOCASE)
  WHERE id = NEW.id;
END;

CREATE TRIGGER posts_album_artist_insert
BEFORE INSERT ON posts
WHEN NEW.album_id IS NOT NULL
  AND NEW.artist_id IS NOT (SELECT artist_id FROM albums WHERE id = NEW.album_id)
BEGIN
  SELECT RAISE(ABORT, 'song artist must match album artist');
END;

CREATE TRIGGER posts_album_artist_update
BEFORE UPDATE OF album_id, artist_id ON posts
WHEN NEW.album_id IS NOT NULL
  AND NEW.artist_id IS NOT (SELECT artist_id FROM albums WHERE id = NEW.album_id)
BEGIN
  SELECT RAISE(ABORT, 'song artist must match album artist');
END;

CREATE TRIGGER albums_artist_change_update_songs
AFTER UPDATE OF artist_id ON albums
WHEN OLD.artist_id != NEW.artist_id
BEGIN
  UPDATE posts
  SET artist_id = NEW.artist_id,
      artist = (SELECT name FROM artists WHERE id = NEW.artist_id)
  WHERE album_id = NEW.id;
END;
