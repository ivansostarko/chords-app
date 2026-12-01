-- Migration 0001: initial schema
-- Apply: npm run db:migrate:local  |  npm run db:migrate:remote

CREATE TABLE IF NOT EXISTS categories (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  slug        TEXT    NOT NULL UNIQUE,
  description TEXT    NOT NULL DEFAULT '',
  color       TEXT    NOT NULL DEFAULT '#f2a541',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS posts (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  title          TEXT    NOT NULL,
  slug           TEXT    NOT NULL UNIQUE,
  artist         TEXT    NOT NULL DEFAULT '',
  category_id    INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  -- Song body. Lyrics + chords + optional tab blocks (see docs/CONTENT_FORMAT.md)
  content        TEXT    NOT NULL DEFAULT '',
  content_format TEXT    NOT NULL DEFAULT 'chordpro'
                 CHECK (content_format IN ('chordpro', 'chords_over_words', 'ultimate_guitar')),
  song_key       TEXT    NOT NULL DEFAULT '',
  capo           INTEGER NOT NULL DEFAULT 0 CHECK (capo BETWEEN 0 AND 12),
  tuning         TEXT    NOT NULL DEFAULT 'Standard (E A D G B E)',
  tempo          INTEGER,
  difficulty     TEXT    NOT NULL DEFAULT 'beginner'
                 CHECK (difficulty IN ('beginner', 'intermediate', 'advanced')),
  video_url      TEXT    NOT NULL DEFAULT '',
  notes          TEXT    NOT NULL DEFAULT '',
  -- Normalised, comma separated, lowercase: "rock,acoustic,90s"
  tags           TEXT    NOT NULL DEFAULT '',
  status         TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  featured       INTEGER NOT NULL DEFAULT 0,
  views          INTEGER NOT NULL DEFAULT 0,
  published_at   TEXT,
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_posts_status_published ON posts (status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_category ON posts (category_id);
CREATE INDEX IF NOT EXISTS idx_posts_artist ON posts (artist);
CREATE INDEX IF NOT EXISTS idx_categories_sort ON categories (sort_order, name);

-- Brute-force protection for the admin login
CREATE TABLE IF NOT EXISTS login_attempts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ip         TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON login_attempts (ip, created_at);
