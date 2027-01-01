# Writing songs — content format

Each song has metadata fields (title, artist, instrument, key, capo, tuning, tempo, difficulty, tags, notes, video) edited in the admin form, and a **body** that holds lyrics, chords and tabs. The body supports three input formats (choose in the editor), optional intro markers, and two kinds of tab blocks that work in any format.

## Intro block

Mark an opening section in any song format with `{start_of_intro}` and `{end_of_intro}`. The editor also accepts `{soi}` and `{eoi}` as short aliases. Add an optional label after a colon, and enter the section using the selected song format:

```text
{start_of_intro: Fingerpicked}
[G]A short [D]opening
{end_of_intro}

[G]The song begins here
```

The intro is rendered before the rest of the song with a subtle visual treatment. It remains part of the song body and is included in print/PDF exports.

## 1. ChordPro (recommended)

Put each chord in square brackets right **before** the syllable where it's played:

```text
[G]Down by the [D/F#]harbour the [Em]lanterns are low
```

### Sections

```text
{start_of_verse: Verse 1}
...
{end_of_verse}

{start_of_chorus}
...
{end_of_chorus}

{start_of_bridge: Bridge}
...
{end_of_bridge}
```

Short forms `{sov}` `{eov}` `{soc}` `{eoc}` `{sob}` `{eob}` also work. To mark a **refren**, use `{start_of_refren}` … `{end_of_refren}` or `{sor}` … `{eor}`; these render the same as verses, without a background. Choruses get an accent bar; bridges a dashed bar.

### Comments & instrumental lines

```text
{comment: Repeat x2}          (or {c: ...})
| [A7] / / / | [D7] / / / |   bars with chords only
[N.C.]Stop!                   no chord
```

### Metronome sync markers

Add a standalone `{sync: N}` line immediately before a ChordPro passage to mark the measure where it begins:

```text
{sync: 1}
[G]First bar of the song
{sync: 5}
[C]A later passage begins at bar five
```

When the song's practice metronome reaches the marked measure, that passage is highlighted. Markers count measures from the start of the metronome, after any count-in, using the selected 3/4 or 4/4 meter. They do not change the printed or parsed lyrics.

### Supported chord names

Anything like `C`, `Cm`, `C7`, `Cmaj7`, `Cm7b5`, `Csus4`, `Cadd9`, `C6/9`, `Cdim7`, `C+`, slash chords `D/F#`. Sharps and flats both work (`F#`, `Gb`). Transposition keeps the suffix and bass note.

Tip: in the editor, select a chord name like `G` and click **[Chord]** to wrap it as `[G]`.
On song pages, hover over a rendered chord to see its chord diagram.

## 2. Chords over words

The common copy-paste format — chords on the line above the lyrics, aligned with spaces:

```text
G           D/F#        Em
Down by the harbour the lanterns are low
```

Use a **monospace-aligned** source. You can keep it as-is, or click **Convert → ChordPro** in the editor to turn it into ChordPro permanently (more robust when lines wrap on phones).

## 3. Ultimate Guitar style

Like chords-over-words, but with section headers in brackets:

```text
[Verse 1]
G        D
Hello world

[Chorus]
C    Am
La la la
```

## Tab blocks (any format)

### ASCII tab — quick and simple

```text
{start_of_tab: Intro riff}
e|-----------------|
B|-----------------|
G|-----0-----0-----|
D|---0---0-----0---|
A|-----------------|
E|-3---------------|
{end_of_tab}
```

`{sot}` / `{eot}` also work. Rendered in a monospace box exactly as typed (whitespace preserved). Not transposed.

### alphaTex — real notation, tablature and playback

Rendered by [alphaTab](https://alphatab.net): standard notation + tab, playback with adjustable speed and volume, and a cursor that follows the music.

```text
{start_of_alphatex: Intro riff}
\title "Intro riff"
\tempo 92
.
\track "Guitar"
\staff {score tabs}
\tuning (E4 B3 G3 D3 A2 E2)
\lyrics "The words align with successive notes"
:8 3.6 0.4 0.3 0.4 0.3 0.4 0.3 0.4 | 0.5 2.4 0.3 2.4 0.3 2.4 0.3 2.4 |
{end_of_alphatex}
```

alphaTex cheat-sheet:

| Syntax | Meaning |
|---|---|
| `fret.string` | A note — `3.6` = 3rd fret on the 6th (low E) string |
| `:4` `:8` `:16` | Set duration (quarter, eighth, sixteenth) for following notes |
| `(0.3 2.2)` | Notes played together (a chord) |
| `r` | Rest |
| `\|` | Bar line |
| `\staff {tabs}` | Tab only · `{score tabs}` notation + tab · `{score}` notation only |
| `\tuning (...)` | String tuning, high to low |
| `\tempo 92` | Tempo in BPM |
| `\lyrics "..."` | Lyrics aligned to successive beats; separate syllables with spaces |
| `3.6{h}` `5.3{b (0 4)}` `7.2{v}` | Hammer-on, bend, vibrato (effects in `{}`) |

Full reference: <https://alphatab.net/docs/alphatex/introduction>. alphaTex blocks are not transposed (the fret numbers are absolute).

In the admin song editor, expand **Visual alphaTex tablature editor** to enter fret numbers by string and beat. Choose a note duration for each beat, optionally enter lyrics aligned to successive beats, and select **Convert grid to alphaTex**; this replaces the matching instrument's alphaTex block or adds one while preserving other song content. Existing alphaTex note events, chords and lyrics are loaded into the editor when they use standard syntax. Choose **Tablature only** to hide standard notation; this writes `\staff {tabs}` into alphaTex while keeping the notes available as tablature.

The visual editor can maintain separate Guitar and Ukulele alphaTex blocks in the same song. It labels new blocks with the instrument (for example, `{start_of_alphatex: Ukulele: Intro}`), and identifies older blocks from their tuning or track when possible. Label edits are saved to the content as you type. In the admin **AlphaTex track manager**, choose a score, preview one track or all tracks, edit each track's notation, rename tracks, add a guitar or ukulele track, and remove tracks (the final track is protected). New tracks start with a rest; the full AlphaTex source remains available for advanced score edits. The song page also provides a selector to show and play one track on its own, or show/play all tracks together. Converting the visual grid preserves imported multi-track blocks and adds a separate editable instrument tab.

## Metadata fields

| Field | Notes |
|---|---|
| Key | Original key. Displayed and used to choose sharps/flats when transposing. |
| Capo | 0–12. Shown on the song page. Chords are written as shapes you play. |
| Instrument | Choose Guitar or Ukulele. Standard chord diagrams use the matching instrument database. |
| Tuning | Free text; presets are filtered by instrument. Standard guitar and ukulele voicings use chords-db. Other recognized six-string tunings generate chord shapes from the tuning notes. Existing songs whose tuning mentions Ukulele retain the ukulele instrument when migrated. |
| Tags | Comma separated; normalised to lowercase slugs (`Folk Rock` → `folk-rock`). |
| Strumming pattern | Optional sequence of up to 32 space-separated strokes, shown on the song page and selected by default in its practice metronome. Use `D` (down), `U` (up), `x` (muted), and `-` (rest). |
| Notes | Public plain text displayed on the song page — tips and other song notes. Line breaks are preserved. |
| Internal notes | Private admin-only notes; never included in public song responses. |
| Video | YouTube or Vimeo URL, embedded privacy-friendly (`youtube-nocookie.com`, Vimeo `dnt=1`). |
| Featured | Shows the song on the home page. |
| Status | Active songs are public; drafts are only visible in the admin. |

## Site settings and SEO

The admin **Settings** page accepts a Google Analytics 4 measurement ID and Microsoft Clarity project ID; it does not accept executable snippets. These optional providers load only after visitor consent, which can be changed using **Cookie settings** in the site footer. Public pages expose canonical/meta information, and `/sitemap.xml` plus `/llms.txt` provide machine-readable discovery links. The privacy policy and terms of use are application-specific starting drafts and should be reviewed by the site operator.

## Importing files

Use **Import .cho / Guitar Pro** in the editor. `.cho`, `.pro` and `.txt` files are loaded as text into the ChordPro editor. Guitar Pro `.gp3`–`.gp7` and `.gpx` files are parsed in the browser by alphaTab and converted to an alphaTex tab block; imported notation is retained with the song body and rendered by alphaTab.
