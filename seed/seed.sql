-- Demo content so a fresh install doesn't look empty.
-- Apply: npm run db:seed:local   (safe to re-run; uses INSERT OR IGNORE)
-- The song below is an original public-domain-style demo written for this project.

INSERT OR IGNORE INTO categories (name, slug, description, color, sort_order) VALUES
  ('Rock',      'rock',      'Riffs, power chords and big choruses.',        '#e4572e', 1),
  ('Acoustic',  'acoustic',  'Campfire songs and fingerstyle favourites.',   '#f2a541', 2),
  ('Blues',     'blues',     '12-bar shuffles, turnarounds and licks.',      '#3a86ff', 3),
  ('Exercises', 'exercises', 'Scales, warm-ups and technique drills.',       '#2ec4b6', 4);

INSERT OR IGNORE INTO posts
  (title, slug, artist, category_id, content, content_format, song_key, capo, tuning, tempo, difficulty, notes, tags, status, featured, published_at)
VALUES
(
  'Harbour Lights', 'harbour-lights', 'Demo Song',
  (SELECT id FROM categories WHERE slug = 'acoustic'),
  '{start_of_verse: Verse 1}
[G]Down by the [D/F#]harbour the [Em]lanterns are low
[C]Boats in the [G]water are [D]rocking slow
[G]Somebody''s [D/F#]singing a [Em]song I know
[C]Carry me [D]home, carry me [G]home
{end_of_verse}

{start_of_chorus}
[C]Oh the [D]harbour [G]lights, [Em]shining through the [C]night
[Am7]Guide me [D]back to [G]you
{end_of_chorus}

{start_of_tab: Intro riff}
e|-----------------|-----------------|
B|-----------------|-----------------|
G|-----0-----0-----|-----0-----0-----|
D|---0---0-----0---|---2---2-----2---|
A|-----------------|-0---------------|
E|-3---------------|-----------------|
{end_of_tab}

{start_of_alphatex: Intro riff (notation)}
\title "Intro riff"
\tempo 92
.
\track "Guitar"
\staff {score tabs}
\tuning (E4 B3 G3 D3 A2 E2)
:8 3.6 0.4 0.3 0.4 0.3 0.4 0.3 0.4 | 0.5 2.4 0.3 2.4 0.3 2.4 0.3 2.4 |
{end_of_alphatex}

{comment: Repeat chorus twice to finish}',
  'chordpro', 'G', 0, 'Standard (E A D G B E)', 92, 'beginner',
  'Strumming pattern: D – D U – U D U. Let the G ring at the end.',
  'demo,campfire,folk', 'published', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
),
(
  'Twelve Bar Shuffle in A', 'twelve-bar-shuffle-in-a', 'Exercise',
  (SELECT id FROM categories WHERE slug = 'blues'),
  '{comment: Swing the eighth notes}

{start_of_verse: 12-bar form}
| [A7] / / / | [D7] / / / | [A7] / / / | [A7] / / / |
| [D7] / / / | [D7] / / / | [A7] / / / | [A7] / / / |
| [E7] / / / | [D7] / / / | [A7] / / / | [E7] / / / |
{end_of_verse}

{start_of_alphatex: Shuffle pattern}
\title "A shuffle"
\tempo 110
.
\track "Guitar"
\staff {tabs}
\tuning (E4 B3 G3 D3 A2 E2)
:8 (0.5 2.4) (0.5 2.4) (0.5 4.4) (0.5 4.4) (0.5 2.4) (0.5 2.4) (0.5 4.4) (0.5 4.4) |
{end_of_alphatex}',
  'chordpro', 'A', 0, 'Standard (E A D G B E)', 110, 'beginner',
  'Classic boogie pattern on the A and D strings.',
  'blues,shuffle,12-bar', 'published', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);
