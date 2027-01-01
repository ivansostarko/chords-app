import { ChordProFormatter, ChordsOverWordsParser, UltimateGuitarParser } from 'chordsheetjs';
import type { AlbumSummary, ContentFormat, Post, PostInput, PostRevision, SongComment, SongInstrument } from '../../../shared/types';
import { slugify } from '../../../shared/slug';
import { api, ApiError } from '../../api';
import {
  appendAlphaTexTrack,
  alphaTexTabEventCount,
  hasTabsOnlyAlphaTex,
  extractAlphaTexLyrics,
  initialTabGrid,
  MAX_TAB_BEATS,
  parseAlphaTexTab,
  parseAlphaTexTracks,
  removeAlphaTexTrack,
  replaceAlphaTexBlockSource,
  replaceAlphaTexTrackSource,
  renameAlphaTexTrack,
  renameAlphaTexBlock,
  setAlphaTexStaffMode,
  tabGridToAlphaTex,
  tabStringNames,
  upsertAlphaTexBlock,
  upsertAlphaTexBlockByLabel,
  type TabBeat,
} from '../../render/alphatex-editor';
import { exportGuitarPro, importGuitarPro } from '../../render/alphatab';
import { mountSheet, type MountedSheet } from '../../render/mount';
import {
  alphaTexInstrument,
  alphaTexLabelInstrument,
  alphaTexTrackCount,
  splitSegments,
} from '../../render/segments';
import { navigate, type View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { $, $$, debounce, formatDate, html, setHTML } from '../../ui/dom';
import { icon } from '../../ui/icons';
import { confirmDialog, toast } from '../../ui/toast';
import { adminLayout, handleAdminError, requireAuth } from './shell';

const KEYS = ['', 'C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B',
  'Cm', 'C#m', 'Dm', 'D#m', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];
const TUNINGS: Record<SongInstrument, string[]> = {
  guitar: ['Standard (E A D G B E)', 'Drop D (D A D G B E)', 'Half step down (Eb Ab Db Gb Bb Eb)',
    'Full step down (D G C F A D)', 'Open G (D G D G B D)', 'Open D (D A D F# A D)', 'DADGAD (D A D G A D)'],
  ukulele: ['Ukulele (G C E A)', 'Ukulele (A D F# B)'],
};
const TAB_DURATIONS = [-4, -2, 1, 2, 4, 8, 16, 32, 64, 128, 256];
const TAB_EFFECTS = [
  ['', 'No effect'],
  ['hammer', 'Hammer-on'],
  ['pull', 'Pull-off'],
  ['bend', 'Bend'],
  ['vibrato', 'Vibrato'],
  ['slide', 'Legato slide'],
  ['shift', 'Shift slide'],
  ['slideIn', 'Slide in'],
  ['slideOut', 'Slide out'],
  ['palmMute', 'Palm mute'],
  ['staccato', 'Staccato'],
  ['ghost', 'Ghost note'],
  ['accent', 'Accent'],
  ['tenuto', 'Tenuto'],
  ['letRing', 'Let ring'],
];
const PITCH_PRESETS = Array.from({ length: 5 }, (_, octave) => 2 + octave)
  .flatMap((octave) => ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
    .map((note) => `${note}${octave}`));

function durationLabel(duration: number): string {
  return ({ [-4]: 'Quadruple whole', [-2]: 'Double whole', 1: 'Whole', 2: 'Half', 4: 'Quarter',
    8: 'Eighth', 16: '16th', 32: '32nd', 64: '64th', 128: '128th', 256: '256th' } as Record<number, string>)[duration]!;
}

function defaultAlphaTuning(instrument: SongInstrument): string {
  return instrument === 'ukulele' ? 'A4 E4 C4 G4' : 'E4 B3 G3 D3 A2 E2';
}

function alphaTexTimeSignature(source: string): string {
  const match = /\\ts\s*\(\s*(\d+)\s+(\d+)\s*\)/i.exec(source);
  return match ? `${match[1]}/${match[2]}` : '4/4';
}

function tabGridMarkup(beats: TabBeat[], instrument: SongInstrument, mode: string, beatsPerMeasure: number) {
  const strings = tabStringNames(instrument);
  return html`
    <div class="alpha-score" aria-label="Visual score editor">
      <div class="alpha-beat-list">
        ${beats.map((beat, beatIndex) => html`
          <fieldset class="alpha-beat">
            <legend class="sr-only">Bar ${Math.floor(beatIndex / beatsPerMeasure) + 1}, beat ${beatIndex % beatsPerMeasure + 1}</legend>
            <div class="alpha-beat-head">
              <strong>${Math.floor(beatIndex / beatsPerMeasure) + 1}.${beatIndex % beatsPerMeasure + 1}</strong>
              <select data-grid-duration="${beatIndex}" aria-label="Beat ${beatIndex + 1} note duration">
                ${TAB_DURATIONS.map((duration) => html`<option value="${duration}" ${duration === beat.duration ? 'selected' : ''}>${durationLabel(duration)}</option>`)}
              </select>
              <button type="button" class="alpha-beat-remove" data-tab-beat="remove-at" data-beat-index="${beatIndex}"
                aria-label="Remove beat ${beatIndex + 1}" title="Remove beat" ${beats.length <= 1 ? 'disabled' : ''}>×</button>
            </div>
            ${mode === 'fretboard' ? html`
              <div class="alpha-beat-strings">
                ${strings.map((name, stringIndex) => html`
                  <label class="alpha-string">
                    <span class="alpha-string-name">${name}<small>${stringIndex + 1}</small></span>
                    <span class="alpha-string-line">
                      <input type="number" min="0" max="36" inputmode="numeric" data-grid-fret="${beatIndex}" data-grid-string="${stringIndex}"
                        value="${beat.frets[stringIndex] ?? ''}" aria-label="Fret on ${name} string, beat ${beatIndex + 1}" placeholder="–" />
                    </span>
                  </label>`)}
              </div>` : html`
              <label class="field alpha-score-note">
                <span>${mode === 'pitched' ? 'Note(s)' : 'Drum articulation(s)'}</span>
                <input type="text" data-grid-event="${beatIndex}" value="${mode === 'pitched' ? beat.pitch ?? '' : beat.articulation ?? ''}"
                  aria-label="${mode === 'pitched' ? 'Pitch' : 'Drum articulation'} at beat ${beatIndex + 1}"
                  placeholder="${mode === 'pitched' ? 'C4 or C4 E4 G4' : '35 38'}" />
              </label>`}
            <div class="alpha-beat-options">
              <label class="check"><input type="checkbox" data-grid-rest="${beatIndex}" ${beat.rest ? 'checked' : ''} /> Rest</label>
              <label class="field"><span>Effect</span><select data-grid-effect="${beatIndex}">
                ${TAB_EFFECTS.map(([value, label]) => html`<option value="${value}" ${value === (beat.effect ?? '') ? 'selected' : ''}>${label}</option>`)}
              </select></label>
              <label class="field"><span>Tie from previous</span><select data-grid-tie="${beatIndex}">
                <option value="" ${!beat.tie ? 'selected' : ''}>None</option>
                <option value="tie" ${beat.tie ? 'selected' : ''}>Continue tie</option>
              </select></label>
            </div>
          </fieldset>`)}
      </div>
    </div>`;
}

const SNIPPETS: Record<string, { label: string; text: string; cursor?: number }> = {
  intro: { label: 'Intro', text: '{start_of_intro}\n\n{end_of_intro}\n', cursor: 17 },
  verse: { label: 'Verse', text: '{start_of_verse: Verse 1}\n\n{end_of_verse}\n', cursor: 26 },
  chorus: { label: 'Chorus', text: '{start_of_chorus}\n\n{end_of_chorus}\n', cursor: 18 },
  refren: { label: 'Refren', text: '{start_of_refren: Refren}\n\n{end_of_refren}\n', cursor: 26 },
  bridge: { label: 'Bridge', text: '{start_of_bridge: Bridge}\n\n{end_of_bridge}\n', cursor: 26 },
  chord: { label: '[Chord]', text: '[]', cursor: 1 },
  comment: { label: 'Comment', text: '{comment: }', cursor: 10 },
  tab: {
    label: 'ASCII tab',
    text: '{start_of_tab: Riff}\ne|-----------------|\nB|-----------------|\nG|-----------------|\nD|-----------------|\nA|-----------------|\nE|-----------------|\n{end_of_tab}\n',
  },
  alphatex: {
    label: 'alphaTex tab',
    text: '{start_of_alphatex: Riff}\n\\title "Riff"\n\\tempo 100\n.\n\\track "Guitar"\n\\staff {score tabs}\n\\tuning (E4 B3 G3 D3 A2 E2)\n:8 0.6 2.6 3.6 0.5 2.5 3.5 0.4 2.4 | :4 (0.3 2.2) r :2 3.2 |\n{end_of_alphatex}\n',
  },
};

const HELP = html`
  <details class="help">
    <summary>${icon('keyboard', 15)} Format cheat-sheet</summary>
    <div class="help-body">
      <p><b>ChordPro</b> — chords in brackets before the syllable: <code>[G]Hello [D/F#]world</code></p>
      <p>Sections: <code>{start_of_verse: Verse 1}</code> … <code>{end_of_verse}</code>, also <code>chorus</code>, <code>refren</code>, <code>bridge</code>. Comment: <code>{comment: Repeat x2}</code></p>
      <p><b>Refren</b> — use <code>{start_of_refren}</code> … <code>{end_of_refren}</code> (or <code>{sor}</code> … <code>{eor}</code>). It renders the same as a verse, without a background.</p>
      <p><b>Intro</b> — wrap the opening with <code>{start_of_intro}</code> … <code>{end_of_intro}</code> (or <code>{soi}</code> … <code>{eoi}</code>). Intro text uses the selected song format.</p>
      <p><b>Chords over words</b> — paste lines of chords above lyrics; switch format and use <i>Convert → ChordPro</i>.</p>
      <p><b>ASCII tab</b> — <code>{start_of_tab: Label}</code> … <code>{end_of_tab}</code> (rendered monospace, not transposed).</p>
      <p><b>Notation / tab</b> — <code>{start_of_alphatex: Label}</code> … <code>{end_of_alphatex}</code> with <a href="https://alphatab.net/docs/alphatex/introduction" target="_blank" rel="noopener">alphaTex</a>. Notes are <code>fret.string</code>, <code>:8</code> sets duration, <code>(0.3 2.2)</code> is a chord, <code>r</code> a rest, <code>|</code> a bar line.</p>
      <p>Shortcuts: <kbd>Ctrl/⌘ S</kbd> save · <kbd>Ctrl/⌘ Enter</kbd> save &amp; view</p>
    </div>
  </details>`;

function alphaTexForInstrument(content: string, instrument: SongInstrument, fallback: SongInstrument) {
  const blocks = splitSegments(content).filter((segment) => segment.type === 'alphatex');
  return blocks.find((segment) => alphaTexLabelInstrument(segment.label) === instrument)
    ?? blocks.find((segment) => alphaTexTrackCount(segment.source) <= 1
      && alphaTexInstrument(segment.source, segment.label, fallback) === instrument)
    ?? blocks.find((segment) => alphaTexInstrument(segment.source, segment.label, fallback) === instrument);
}

function editorForm(
  p: Partial<Post>,
  revisions: PostRevision[],
  artists: { id: number; artist: string }[],
  albums: AlbumSummary[],
) {
  const instrument = p.instrument ?? (/ukulele/i.test(p.tuning ?? '') ? 'ukulele' : 'guitar');
  const alphaTex = alphaTexForInstrument(p.content ?? '', instrument, instrument);
  const alphaTexBlocks = splitSegments(p.content ?? '').filter((segment) => segment.type === 'alphatex');
  const hasMultiTrackAlphaTex = alphaTexBlocks.some((segment) => parseAlphaTexTracks(segment.source).length > 1);
  const tabGridSource = alphaTex && alphaTexTrackCount(alphaTex.source) <= 1 ? alphaTex.source : undefined;
  const tabGridTooLong = Boolean(tabGridSource && alphaTexTabEventCount(tabGridSource) > MAX_TAB_BEATS);
  const tabGrid = initialTabGrid(tabGridTooLong ? undefined : tabGridSource, instrument);
  const tabLyrics = alphaTex ? extractAlphaTexLyrics(alphaTex.source) : '';
  const alphaLabel = alphaTex?.label.replace(/^(?:guitar|ukulele)\s*:\s*/i, '') || 'Tab';
  const alphaMeter = alphaTex ? alphaTexTimeSignature(alphaTex.source) : '4/4';
  const opt = (v: string, cur: string | undefined, label = v) => html`<option value="${v}" ${v === (cur ?? '') ? 'selected' : ''}>${label}</option>`;
  return html`
    <form class="editor" id="editor" novalidate>
      <div class="editor-bar">
        <a href="/admin/posts" class="icon-btn" aria-label="Back to songs">←</a>
        <div class="grow editor-title">
          <strong>${p.id ? 'Edit song' : 'New song'}</strong>
          <span class="status status--${p.status ?? 'draft'}" id="status-pill">${p.status === 'published' ? 'Active' : 'Draft'}</span>
          <span class="dirty muted small" id="dirty" hidden>● unsaved</span>
        </div>
        <div class="seg-toggle show-sm" role="tablist">
          <button type="button" class="is-on" data-pane="edit">Edit</button>
          <button type="button" data-pane="preview">Preview</button>
        </div>
        ${p.id ? html`<button type="button" class="icon-btn danger hide-sm" data-act="delete" title="Delete" aria-label="Delete">${icon('trash', 16)}</button>` : ''}
        ${p.id && p.status === 'published' ? html`<a class="btn btn-ghost hide-sm" href="/song/${p.slug}" target="_blank" rel="noopener">${icon('external', 15)} View</a>` : ''}
        <button type="submit" class="btn" data-status="draft">${icon('save', 15)} <span class="hide-sm">Save as </span>draft</button>
        <button type="submit" class="btn btn-primary" data-status="published">${p.status === 'published' ? 'Update active' : 'Set active'}</button>
      </div>

      <div class="editor-grid" data-pane-active="edit">
        <section class="editor-pane pane-edit">
          <div class="field-grid">
            <label class="field span-2"><span>Title *</span><input name="title" value="${p.title ?? ''}" required maxlength="160" /><em class="field-error" data-for="title"></em></label>
            <label class="field"><span>Artist</span><select name="artist_id"><option value="">No artist</option>
              ${artists.map((artist) => html`<option value="${artist.id}" ${p.artist_id === artist.id ? 'selected' : ''}>${artist.artist}</option>`)}
            </select><em class="field-error" data-for="artist_id"></em><small class="muted"><a href="/admin/artists">Manage artists</a></small></label>
            <label class="field"><span>Album</span><select name="album_id"><option value="">No album</option>
              ${albums.filter((album) => album.artist_id === p.artist_id).map((album) => html`<option value="${album.id}" data-artist-id="${album.artist_id}" ${p.album_id === album.id ? 'selected' : ''}>${album.title}</option>`)}
            </select><em class="field-error" data-for="album_id"></em><small class="muted"><a href="/admin/albums">Manage albums</a></small></label>
            <input type="hidden" name="category_id" value="${p.category_id ?? ''}" />
          </div>

          <div class="content-head">
            <div class="snippets" role="toolbar" aria-label="Insert">
              ${Object.entries(SNIPPETS).map(([k, s]) => html`<button type="button" class="chip-btn" data-snippet="${k}">${s.label}</button>`)}
            </div>
            <label class="format-select">Format
              <select name="content_format">
                ${opt('chordpro', p.content_format, 'ChordPro')}
                ${opt('chords_over_words', p.content_format, 'Chords over words')}
                ${opt('ultimate_guitar', p.content_format, 'Ultimate Guitar')}
              </select>
            </label>
            <button type="button" class="chip-btn" data-act="convert" ${p.content_format && p.content_format !== 'chordpro' ? '' : 'hidden'}>Convert → ChordPro</button>
            <label class="chip-btn import-file">Import .cho / Guitar Pro<input type="file" data-act="import" accept=".cho,.pro,.txt,.gp,.gp3,.gp4,.gp5,.gp6,.gp7,.gpx" /></label>
            <button type="button" class="chip-btn" data-act="export-gp">Export Guitar Pro 7</button>
          </div>
          <textarea name="content" class="content-input" spellcheck="false" placeholder="{start_of_verse}
[G]Write your [C]lyrics with [D]chords here
{end_of_verse}">${p.content ?? ''}</textarea>
          <em class="field-error" data-for="content"></em>
          <details class="meta-box alpha-track-manager" data-alpha-track-manager ${alphaTexBlocks.length ? '' : 'hidden'}
            ${hasMultiTrackAlphaTex ? 'open' : ''}>
            <summary>AlphaTex track manager <span class="alpha-track-count" data-alpha-track-count></span></summary>
            <div class="alpha-track-manager-body">
              <p class="muted small">Manage tracks in each AlphaTex score. Preview tracks independently, edit notation, rename or remove tracks, and add a guitar or ukulele track. Use the AlphaTex source above for advanced score settings.</p>
              <label class="field alpha-track-score" data-alpha-track-score><span>AlphaTex score</span><select data-alpha-track-block aria-label="Choose AlphaTex score"></select></label>
              <div class="alpha-track-list" data-alpha-track-list></div>
              <div class="alpha-track-add">
                <label class="field"><span>New track name</span><input data-alpha-track-new-name value="New Guitar Track" maxlength="80" /></label>
                <label class="field"><span>Tuning</span><select data-alpha-track-new-instrument>
                  <option value="guitar" ${instrument === 'guitar' ? 'selected' : ''}>Guitar</option>
                  <option value="ukulele" ${instrument === 'ukulele' ? 'selected' : ''}>Ukulele</option>
                </select></label>
                <button type="button" class="btn btn-primary btn-sm" data-act="add-alpha-track">Add track</button>
              </div>
            </div>
          </details>
          <details class="meta-box alpha-grid-editor" data-alpha-grid open>
            <summary>Visual score editor <span class="muted small">notes · effects · live preview</span></summary>
            <p class="muted small">Create or edit up to 64 beats with a live AlphaTab preview. Enter pitches as C4 or C4 E4 G4; percussion accepts AlphaTab articulation names or numeric values. Existing multi-track scores remain intact; use the track manager to open supported tab tracks in the visual grid.</p>
            <div class="alpha-grid-controls">
              <label class="field alpha-grid-label"><span>Entry mode</span><select data-grid-mode aria-label="Score entry mode">
                <option value="fretboard">Guitar / ukulele tab</option>
                <option value="pitched">Pitched notes / chords</option>
                <option value="percussion">Percussion</option>
              </select></label>
              <label class="field alpha-grid-label"><span>Time signature</span><input data-grid-meter value="${alphaMeter}"
                aria-label="Time signature" inputmode="numeric" placeholder="4/4" /></label>
              <label class="field alpha-grid-label"><span>Track name</span><input data-grid-label value="${alphaLabel}" maxlength="80" /></label>
              <label class="field alpha-grid-label" data-grid-tuning-label><span>String tuning (high to low)</span>
                <input data-grid-tuning value="${defaultAlphaTuning(instrument)}" placeholder="E4 B3 G3 D3 A2 E2" /></label>
            </div>
            <div class="alpha-pitch-tools" data-pitch-tools hidden>
              <label class="field"><span>Pitch picker</span><select data-grid-pitch-preset>
                ${PITCH_PRESETS.map((pitch) => html`<option value="${pitch}">${pitch}</option>`)}
              </select></label>
              <button type="button" class="btn btn-ghost btn-sm" data-act="add-grid-pitch">Add to selected beat</button>
              <span class="muted small" data-grid-pitch-status>Select a note field in the score first.</span>
            </div>
            <label class="field alpha-grid-label"><span>Tab instrument</span><select data-alpha-instrument aria-label="Tab instrument">
              <option value="guitar" ${instrument === 'guitar' ? 'selected' : ''}>Guitar</option>
              <option value="ukulele" ${instrument === 'ukulele' ? 'selected' : ''}>Ukulele</option>
            </select></label>
            <label class="field alpha-grid-label alpha-grid-lyrics" data-grid-lyrics-wrap><span>Lyrics</span><textarea data-grid-lyrics rows="2" maxlength="1000" placeholder="One word or syllable per beat">${tabLyrics}</textarea></label>
            <div class="alpha-grid-wrap" data-tab-grid>${tabGridMarkup(tabGrid, instrument, 'fretboard', 4)}</div>
            <p class="field-error" data-grid-limit-warning ${tabGridTooLong ? '' : 'hidden'}>
              This score exceeds the 64-event visual limit. Use the AlphaTex source editor to avoid truncating it.
            </p>
            <p class="field-error" data-grid-preview-error role="status" aria-live="polite"></p>
            <div class="alpha-grid-actions">
              <button type="button" class="btn btn-ghost btn-sm" data-tab-beat="add" ${tabGrid.length >= MAX_TAB_BEATS ? 'disabled' : ''}>Add beat</button>
              <button type="button" class="btn btn-ghost btn-sm" data-tab-beat="remove" ${tabGrid.length <= 1 ? 'disabled' : ''}>Remove last beat</button>
              <label class="check"><input type="checkbox" data-tabs-only ${hasTabsOnlyAlphaTex(p.content ?? '', instrument, instrument) ? 'checked' : ''} /> Tablature only (hide standard notation)</label>
              <button type="button" class="btn btn-primary btn-sm" data-act="apply-tab-grid"
                ${tabGridTooLong ? 'disabled title="This score is too long for a safe visual replacement"' : ''}>Apply score to song</button>
            </div>
          </details>
          ${HELP}

          <details class="meta-box" open>
            <summary>Song details</summary>
            <div class="field-grid">
              <label class="field"><span>Key</span><select name="song_key">${KEYS.map((k) => opt(k, p.song_key, k || '—'))}</select></label>
              <label class="field"><span>Capo</span><select name="capo">${Array.from({ length: 13 }, (_, i) => opt(String(i), String(p.capo ?? 0), i ? `Fret ${i}` : 'No capo'))}</select></label>
              <label class="field"><span>Instrument</span><select name="instrument">
                <option value="guitar" ${instrument === 'guitar' ? 'selected' : ''}>Guitar</option>
                <option value="ukulele" ${instrument === 'ukulele' ? 'selected' : ''}>Ukulele</option>
              </select><small class="muted">Sets the instrument used for chord diagrams.</small></label>
              <label class="field"><span>Tuning</span><input name="tuning" value="${p.tuning ?? TUNINGS[instrument][0]}" list="tuning-list" maxlength="80" /><datalist id="tuning-list">${TUNINGS[instrument].map((t) => html`<option value="${t}"></option>`)}</datalist></label>
              <label class="field span-2"><span>Song artwork (legacy)</span><input type="hidden" name="album_art_key" value="${p.album_art_key ?? ''}" />
                <input type="file" data-act="album-art" accept="image/jpeg,image/png,image/webp,image/avif" />
                <small class="muted">JPEG, PNG, WebP or AVIF; maximum 5 MB.</small>
                <span id="album-art-preview">${p.album_art_key ? html`<img class="album-art-preview" src="/media/${p.album_art_key}" alt="Album art preview" />` : ''}</span>
              </label>
              <label class="field"><span>Tempo (bpm)</span><input name="tempo" type="number" min="20" max="400" value="${p.tempo ?? ''}" /><em class="field-error" data-for="tempo"></em></label>
              <label class="field span-2"><span>Strumming pattern</span><input name="rhythm" value="${p.rhythm ?? ''}" maxlength="100" placeholder="D - D U - U D U" />
                <small class="muted">Enter up to 32 strokes separated by spaces: D down, U up, x muted, - rest.</small>
                <em class="field-error" data-for="rhythm"></em></label>
              <label class="field"><span>Difficulty</span><select name="difficulty">${opt('beginner', p.difficulty, 'Beginner')}${opt('intermediate', p.difficulty, 'Intermediate')}${opt('advanced', p.difficulty, 'Advanced')}</select></label>
              <label class="field"><span>Slug</span><input name="slug" value="${p.slug ?? ''}" maxlength="80" placeholder="auto" /><small class="muted">/song/<b id="slug-preview">${p.slug ?? ''}</b></small><em class="field-error" data-for="slug"></em></label>
              <label class="field span-2"><span>Tags <small class="muted">comma separated</small></span><input name="tags" value="${(p.tags ?? []).join(', ')}" placeholder="rock, acoustic, 90s" /></label>
              <label class="field span-2"><span>Video URL <small class="muted">YouTube or Vimeo</small></span><input name="video_url" type="url" value="${p.video_url ?? ''}" placeholder="https://www.youtube.com/watch?v=…" /><em class="field-error" data-for="video_url"></em></label>
              <label class="field span-2"><span>Notes <small class="muted">strumming pattern, tips…</small></span><textarea name="notes" rows="3" maxlength="5000">${p.notes ?? ''}</textarea></label>
              <label class="field span-2"><span>Internal notes <small class="muted">private · visible only to admins</small></span><textarea name="internal_notes" rows="3" maxlength="5000">${p.internal_notes ?? ''}</textarea></label>
              <label class="check span-2"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''} /> Feature on the home page</label>
            </div>
          </details>
          ${p.id ? html`<details class="meta-box"><summary>Revision history (${revisions.length})</summary>
            ${revisions.length ? html`<ul class="revision-list">${revisions.map((revision) => html`<li><span>${revision.created_at}</span><button type="button" class="btn btn-ghost" data-act="restore" data-revision="${revision.id}">Restore</button></li>`)}</ul>` : html`<p class="muted">No previous versions yet. A snapshot is created each time you save changes.</p>`}
          </details>` : ''}
          ${p.id ? html`<details class="meta-box admin-comments" data-admin-comments>
            <summary>Comments <span class="muted" data-comments-count></span></summary>
            <div class="admin-comments-body">
              <p class="muted small" data-comments-status role="status">Open to load comments.</p>
              <div data-comments-list></div>
              <nav class="admin-comment-pages" data-comments-pages aria-label="Comment pages" hidden>
                <button type="button" class="btn btn-ghost btn-sm" data-comments-page="prev">Previous</button>
                <span class="muted small" data-comments-page-label></span>
                <button type="button" class="btn btn-ghost btn-sm" data-comments-page="next">Next</button>
              </nav>
            </div>
          </details>` : ''}
        </section>

        <section class="editor-pane pane-preview" aria-label="Preview">
          <div class="preview-head">
            <span class="muted small">Live preview</span>
            <button type="button" class="btn btn-ghost btn-sm" data-preview-player aria-pressed="false">Enable playback</button>
            <span class="preview-errors" id="preview-errors"></span>
          </div>
          <div class="preview-doc">
            <h1 class="song-h1" id="pv-title"></h1>
            <p class="song-by" id="pv-artist"></p>
            <div class="sheet" id="preview" style="--sheet-size:15px"></div>
          </div>
        </section>
      </div>
    </form>`;
}

export function editorView(): View {
  let preview: MountedSheet | null = null;
  let initial = '';
  let current = () => '';
  let saving = false;
  const cleanups: (() => void)[] = [];

  return {
    canLeave() {
      if (saving || current() === initial) return true;
      return window.confirm('You have unsaved changes. Leave anyway?');
    },
    destroy() {
      preview?.destroy();
      cleanups.forEach((c) => c());
    },
    async render(outlet, ctx) {
      if (!(await requireAuth())) return;
      const id = ctx.params.id && ctx.params.id !== 'new' ? Number(ctx.params.id) : null;
      const main = adminLayout(outlet, '/admin/posts', html`<div class="admin-loading">Loading…</div>`);
      const [post, artists, albums, revisions] = await Promise.all([
        id ? api.admin.post(id) : Promise.resolve<Partial<Post>>({ status: 'draft', content_format: 'chordpro', capo: 0 }),
        api.admin.artists(),
        api.admin.albums(),
        id ? api.admin.revisions(id) : Promise.resolve([] as PostRevision[]),
      ]).catch(handleAdminError);
      setTitle(id ? `Edit: ${post.title}` : 'New song', site.name);
      main.classList.add('admin-main--editor');
      setHTML(main, editorForm(post, revisions, artists, albums));

      const form = $('#editor', main) as HTMLFormElement;
      const f = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
      const content = f('content') as unknown as HTMLTextAreaElement;
      const tabGrid = $('[data-tab-grid]', main)!;
      const songInstrument = post.instrument ?? (/ukulele/i.test(post.tuning ?? '') ? 'ukulele' : 'guitar');
      const alphaTexFor = (instrument: SongInstrument) => alphaTexForInstrument(content.value, instrument, songInstrument);
      const alphaTexForGrid = (instrument: SongInstrument) => {
        const segment = alphaTexFor(instrument);
        return segment && alphaTexTrackCount(segment.source) <= 1
          && alphaTexTabEventCount(segment.source) <= MAX_TAB_BEATS
          ? segment.source
          : undefined;
      };
      const alphaTrackManager = $('[data-alpha-track-manager]', main) as HTMLDetailsElement;
      const alphaTrackBlockSelect = $('[data-alpha-track-block]', main) as HTMLSelectElement;
      const alphaTrackScoreField = $('[data-alpha-track-score]', main) as HTMLLabelElement;
      const alphaTrackList = $('[data-alpha-track-list]', main)!;
      const alphaTrackCount = $('[data-alpha-track-count]', main)!;
      const alphaTrackNewName = $('[data-alpha-track-new-name]', main) as HTMLInputElement;
      const alphaTrackNewInstrument = $('[data-alpha-track-new-instrument]', main) as HTMLSelectElement;
      const alphaInstrumentSelect = $('[data-alpha-instrument]', main) as HTMLSelectElement;
      const gridModeSelect = $('[data-grid-mode]', main) as HTMLSelectElement;
      const gridMeterSelect = $('[data-grid-meter]', main) as HTMLInputElement;
      const gridLabel = $('[data-grid-label]', main) as HTMLInputElement;
      const gridTuning = $('[data-grid-tuning]', main) as HTMLInputElement;
      const gridTuningLabel = $('[data-grid-tuning-label]', main) as HTMLLabelElement;
      const gridLyrics = $('[data-grid-lyrics]', main) as HTMLTextAreaElement;
      const tabsOnly = $('[data-tabs-only]', main) as HTMLInputElement;
      const gridPreviewError = $('[data-grid-preview-error]', main)!;
      const gridLimitWarning = $('[data-grid-limit-warning]', main)!;
      const applyGridButton = $('[data-act="apply-tab-grid"]', main) as HTMLButtonElement;
      const previewPlayerButton = $('[data-preview-player]', main) as HTMLButtonElement;
      const pitchTools = $('[data-pitch-tools]', main) as HTMLElement;
      const pitchPreset = $('[data-grid-pitch-preset]', main) as HTMLSelectElement;
      const pitchStatus = $('[data-grid-pitch-status]', main)!;
      let selectedAlphaTexBlock = 0;
      let alphaTexPreviewTrack: { blockIndex: number; trackIndex: number | 'all' } | null = null;
      let alphaTexGridTarget: { blockIndex: number; trackIndex: number } | null = null;
      let previewPlayer = false;
      let gridDirty = false;
      let visualMode = gridModeSelect.value as 'fretboard' | 'pitched' | 'percussion';
      let activeGridBeatIndex: number | null = null;
      const alphaTexTrackDrafts = new Map<string, { blockIndex: number; trackIndex: number; source: string }>();
      const trackDraftKey = (blockIndex: number, trackIndex: number) => `${blockIndex}:${trackIndex}`;
      let tabGridInstrument = alphaInstrumentSelect.value as SongInstrument;
      let tabGridBeats = initialTabGrid(alphaTexForGrid(tabGridInstrument), tabGridInstrument);
      const tabGridDrafts = new Map<SongInstrument, TabBeat[]>([[tabGridInstrument, tabGridBeats]]);
      const tabGridDirtyDrafts = new Map<SongInstrument, boolean>([[tabGridInstrument, false]]);
      const tabTuningDrafts = new Map<SongInstrument, string>([[tabGridInstrument, gridTuning.value]]);
      const tabMeterDrafts = new Map<SongInstrument, string>([[tabGridInstrument, gridMeterSelect.value]]);
      const tabLyricsDrafts = new Map<SongInstrument, string>([
        [tabGridInstrument, extractAlphaTexLyrics(alphaTexFor(tabGridInstrument)?.source ?? '')],
      ]);
      const tabLabelDrafts = new Map<SongInstrument, string>([[tabGridInstrument, gridLabel.value]]);
      const tabStaffDrafts = new Map<SongInstrument, boolean>([[tabGridInstrument, tabsOnly.checked]]);
      const markGridDirty = () => {
        gridDirty = true;
        tabGridDirtyDrafts.set(tabGridInstrument, true);
      };
      const updateGridLimit = () => {
        const selectedGridScore = alphaTexFor(tabGridInstrument);
        const gridTooLong = visualMode === 'fretboard' && !alphaTexGridTarget
          && Boolean(selectedGridScore && alphaTexTrackCount(selectedGridScore.source) <= 1
            && alphaTexTabEventCount(selectedGridScore.source) > MAX_TAB_BEATS);
        gridLimitWarning.hidden = !gridTooLong;
        applyGridButton.disabled = gridTooLong;
        if (gridTooLong) applyGridButton.title = 'This score is too long for a safe visual replacement';
        else applyGridButton.removeAttribute('title');
      };
      const alphaTexBlocks = () => splitSegments(content.value).filter((segment) => segment.type === 'alphatex');
      const commitAlphaTexTrackDrafts = (notify = true) => {
        let updatedContent = content.value;
        for (const draft of alphaTexTrackDrafts.values()) {
          const blocks = splitSegments(updatedContent).filter((segment) => segment.type === 'alphatex');
          const block = blocks[draft.blockIndex];
          if (!block) {
            toast('A track score changed before its notation edits were applied', 'error');
            return false;
          }
          const originalTracks = parseAlphaTexTracks(block.source);
          if (!originalTracks.some((track) => track.index === draft.trackIndex)) {
            toast('A track changed before its notation edits were applied', 'error');
            return false;
          }
          const updatedSource = replaceAlphaTexTrackSource(block.source, draft.trackIndex, draft.source);
          const updatedTrackCount = parseAlphaTexTracks(updatedSource).length;
          const nextContent = replaceAlphaTexBlockSource(updatedContent, draft.blockIndex, updatedSource);
          const updatedBlockCount = splitSegments(nextContent).filter((segment) => segment.type === 'alphatex').length;
          if (updatedTrackCount !== originalTracks.length || updatedBlockCount !== blocks.length) {
            toast('Track notation edits cannot add or remove track directives', 'error');
            return false;
          }
          updatedContent = nextContent;
        }
        const changed = updatedContent !== content.value;
        content.value = updatedContent;
        alphaTexTrackDrafts.clear();
        $$('[data-alpha-track-source-state]', alphaTrackManager).forEach((state) => (state.textContent = ''));
        if (changed) {
          content.dispatchEvent(new Event('input', { bubbles: true }));
          if (notify) toast('Track notation updated', 'ok');
        }
        $('#dirty', main)!.hidden = current() === initial;
        return true;
      };
      const paintAlphaTrackManager = () => {
        const blocks = alphaTexBlocks();
        alphaTrackManager.hidden = blocks.length === 0;
        if (!blocks.length) {
          alphaTexPreviewTrack = null;
          setHTML(alphaTrackList, html`<p class="muted small">Add an alphaTex block to manage its tracks.</p>`);
          alphaTrackCount.textContent = '';
          return;
        }

        if (selectedAlphaTexBlock >= blocks.length) selectedAlphaTexBlock = blocks.length - 1;
        const totalTracks = blocks.reduce((count, block) => count + parseAlphaTexTracks(block.source).length, 0);
        alphaTrackCount.textContent = `${totalTracks} track${totalTracks === 1 ? '' : 's'}${blocks.length > 1 ? ` · ${blocks.length} scores` : ''}`;
        alphaTrackScoreField.hidden = blocks.length < 2;
        setHTML(alphaTrackBlockSelect, html`${blocks.map((block, index) => {
          const tracks = parseAlphaTexTracks(block.source);
          const label = block.label || `Score ${index + 1}`;
          return html`<option value="${index}">${label} · ${tracks.length} track${tracks.length === 1 ? '' : 's'}</option>`;
        })}`);
        alphaTrackBlockSelect.value = String(selectedAlphaTexBlock);

        const selectedBlock = blocks[selectedAlphaTexBlock]!;
        const tracks = parseAlphaTexTracks(selectedBlock.source);
        if (alphaTexPreviewTrack) {
          const previewTracks = parseAlphaTexTracks(blocks[alphaTexPreviewTrack.blockIndex]?.source ?? '');
          const isValidTrack = alphaTexPreviewTrack.trackIndex === 'all'
            || previewTracks.some((track) => track.index === alphaTexPreviewTrack!.trackIndex);
          if (alphaTexPreviewTrack.blockIndex >= blocks.length || !isValidTrack) alphaTexPreviewTrack = null;
        }
        if (!alphaTexPreviewTrack && tracks.length) {
          alphaTexPreviewTrack = { blockIndex: selectedAlphaTexBlock, trackIndex: tracks[0]!.index };
        }
        const previewIndex = alphaTexPreviewTrack?.blockIndex === selectedAlphaTexBlock
          ? alphaTexPreviewTrack.trackIndex
          : null;
        setHTML(alphaTrackList, tracks.length
          ? html`
            <div class="alpha-track-list-head">
              <span class="muted small">${tracks.length} track${tracks.length === 1 ? '' : 's'} in this score</span>
              ${tracks.length > 1 ? html`<button type="button" class="btn btn-ghost btn-sm" data-act="preview-all-alpha-tracks"
                aria-pressed="${previewIndex === 'all'}">Preview all</button>` : ''}
            </div>
            <div class="alpha-track-rows">
              ${tracks.map((track) => {
                const key = trackDraftKey(selectedAlphaTexBlock, track.index);
                const hasDraft = alphaTexTrackDrafts.has(key);
                const trackSource = selectedBlock.source.slice(track.bodyStart, track.bodyEnd);
                const trackInstrument: SongInstrument = /\\tuning\s*\(\s*A4\s+E4\s+C4\s+G4\s*\)/i.test(trackSource)
                  ? 'ukulele'
                  : 'guitar';
                const tabEventCount = alphaTexTabEventCount(trackSource);
                const supportsVisualTab = /\\staff\s*\{[^}]*tabs/i.test(trackSource)
                  && !/(?:bass|drum|percussion|piano|keyboard|violin|vocal)/i.test(track.name);
                return html`
                  <article class="alpha-track-row">
                    <span class="alpha-track-number">Track ${String(track.index + 1).padStart(2, '0')}</span>
                    <label class="field alpha-track-name-field">
                      <span class="sr-only">Track ${track.index + 1} name</span>
                      <input data-alpha-track-name data-track-index="${track.index}" value="${track.name}"
                        maxlength="80" aria-label="Track ${track.index + 1} name" />
                    </label>
                    <div class="alpha-track-actions">
                      <button type="button" class="btn btn-ghost btn-sm" data-act="preview-alpha-track"
                        data-track-index="${track.index}" aria-pressed="${previewIndex === track.index}">Preview</button>
                      <button type="button" class="btn btn-ghost btn-sm" data-act="edit-alpha-track-visually"
                        data-track-index="${track.index}" data-track-instrument="${trackInstrument}"
                        ${!supportsVisualTab || tabEventCount > MAX_TAB_BEATS ? 'disabled' : ''}
                        title="${tabEventCount > MAX_TAB_BEATS ? `Visual grid supports up to ${MAX_TAB_BEATS} events per track` : 'Edit this track in the visual score grid'}">Visual edit</button>
                      <button type="button" class="btn btn-ghost btn-sm" data-act="remove-alpha-track"
                        data-track-index="${track.index}" aria-label="Remove ${track.name} track" title="Remove track"
                        ${tracks.length <= 1 ? 'disabled' : ''}>Remove</button>
                    </div>
                    <details class="alpha-track-source" data-alpha-track-source data-block-index="${selectedAlphaTexBlock}"
                      data-track-index="${track.index}">
                      <summary>Edit notation <span class="alpha-track-draft-state" data-alpha-track-source-state>${hasDraft ? 'Unsaved edits' : ''}</span></summary>
                      <div class="alpha-track-source-body" data-alpha-track-source-body></div>
                    </details>
                  </article>`;
              })}
            </div>`
          : html`<p class="alpha-track-empty muted small">No named tracks found in this score. Add a track below or edit the AlphaTex source.</p>`);
        $$('[data-alpha-track-source]', alphaTrackList).forEach((element) => {
          const details = element as HTMLDetailsElement;
          details.addEventListener('toggle', () => {
            if (!details.open || details.dataset.loaded) return;
            const blockIndex = Number(details.dataset.blockIndex);
            const trackIndex = Number(details.dataset.trackIndex);
            const block = alphaTexBlocks()[blockIndex];
            const track = block && parseAlphaTexTracks(block.source).find((entry) => entry.index === trackIndex);
            if (!block || !track) return;
            const draft = alphaTexTrackDrafts.get(trackDraftKey(blockIndex, trackIndex));
            setHTML($('[data-alpha-track-source-body]', details)!, html`
              <label class="field"><span>Track notation source</span>
                <textarea data-alpha-track-source-input rows="8" spellcheck="false">${draft?.source
                  ?? block.source.slice(track.bodyStart, track.bodyEnd)}</textarea>
              </label>
              <div class="alpha-track-source-actions">
                <button type="button" class="btn btn-primary btn-sm" data-act="apply-alpha-track-source">Apply track edits</button>
              </div>`);
            details.dataset.loaded = 'true';
          });
        });
      };
      const paintTabGrid = () => {
        const meterNumerator = Number(gridMeterSelect.value.split('/')[0]);
        const beatsPerMeasure = Number.isInteger(meterNumerator) && meterNumerator > 0 ? meterNumerator : 4;
        setHTML(tabGrid, tabGridMarkup(tabGridBeats, tabGridInstrument, visualMode, beatsPerMeasure));
        pitchTools.hidden = visualMode !== 'pitched';
        alphaInstrumentSelect.closest('label')!.hidden = visualMode !== 'fretboard';
        gridTuningLabel.hidden = visualMode !== 'fretboard';
        tabsOnly.closest('label')!.hidden = visualMode !== 'fretboard';
        tabsOnly.disabled = Boolean(alphaTexGridTarget);
        updateGridLimit();
        $('[data-tab-beat="add"]', main)!.toggleAttribute('disabled', tabGridBeats.length >= MAX_TAB_BEATS);
        $('[data-tab-beat="remove"]', main)!.toggleAttribute('disabled', tabGridBeats.length <= 1);
      };
      const serializeGrid = (bodyOnly = false) => tabGridToAlphaTex(
        tabGridBeats,
        tabGridInstrument,
        tabsOnly.checked,
        f('tempo').value ? Number(f('tempo').value) : null,
        gridLyrics.value,
        {
          mode: visualMode,
          trackName: gridLabel.value,
          staffMode: tabsOnly.checked ? 'tabs' : 'score-tabs',
          timeSignature: gridMeterSelect.value,
          tuning: gridTuning.value,
          bodyOnly,
        },
      );
      const withGridScore = (source: string) => {
        if (alphaTexGridTarget) {
          const blocks = splitSegments(source).filter((segment) => segment.type === 'alphatex');
          const block = blocks[alphaTexGridTarget.blockIndex];
          if (!block || !parseAlphaTexTracks(block.source).some((track) => track.index === alphaTexGridTarget!.trackIndex)) {
            throw new Error('The selected score track changed. Reload it before applying visual edits.');
          }
          const updatedTrack = replaceAlphaTexTrackSource(
            block.source,
            alphaTexGridTarget.trackIndex,
            serializeGrid(true),
          );
          return replaceAlphaTexBlockSource(source, alphaTexGridTarget.blockIndex, updatedTrack);
        }
        if (visualMode === 'fretboard') {
          const existing = alphaTexFor(tabGridInstrument);
          if (existing && alphaTexTrackCount(existing.source) <= 1
            && alphaTexTabEventCount(existing.source) > MAX_TAB_BEATS) {
            throw new Error(`This score exceeds the ${MAX_TAB_BEATS}-event visual limit. Edit its AlphaTex source instead.`);
          }
        }
        return visualMode === 'fretboard'
          ? upsertAlphaTexBlock(source, serializeGrid(), gridLabel.value, tabGridInstrument, songInstrument)
          : upsertAlphaTexBlockByLabel(source, serializeGrid(), gridLabel.value);
      };
      const collect = (status?: string): PostInput => {
        const fd = new FormData(form);
        const s = (k: string) => String(fd.get(k) ?? '');
        const artistId = s('artist_id') ? Number(s('artist_id')) : null;
        return {
          title: s('title'),
          artist: artists.find((artist) => artist.id === artistId)?.artist ?? '',
          artist_id: artistId,
          album_id: s('album_id') ? Number(s('album_id')) : null,
          slug: s('slug'),
          category_id: s('category_id') ? Number(s('category_id')) : null,
          album_art_key: s('album_art_key'),
          content: s('content'),
          content_format: s('content_format') as ContentFormat,
          instrument: s('instrument') as SongInstrument,
          song_key: s('song_key'),
          capo: Number(s('capo')),
          tuning: s('tuning'),
          tempo: s('tempo') ? Number(s('tempo')) : null,
          rhythm: s('rhythm'),
          difficulty: s('difficulty') as PostInput['difficulty'],
          video_url: s('video_url'),
          notes: s('notes'),
          internal_notes: s('internal_notes'),
          tags: s('tags'),
          featured: fd.get('featured') === 'on',
          status: (status ?? post.status ?? 'draft') as PostInput['status'],
        };
      };
      current = () => JSON.stringify({
        ...collect(),
        status: undefined,
        alphaTexTrackDrafts: [...alphaTexTrackDrafts],
        visualTabGrid: gridDirty || [...tabGridDirtyDrafts.values()].some(Boolean) ? {
          mode: visualMode,
          meter: gridMeterSelect.value,
          tuning: gridTuning.value,
          target: alphaTexGridTarget,
          instrument: tabGridInstrument,
          beats: tabGridBeats,
          lyrics: gridLyrics.value,
          label: gridLabel.value,
          tabsOnly: tabsOnly.checked,
          drafts: [...tabGridDrafts],
          lyricsDrafts: [...tabLyricsDrafts],
          labelDrafts: [...tabLabelDrafts],
          tuningDrafts: [...tabTuningDrafts],
          meterDrafts: [...tabMeterDrafts],
          staffDrafts: [...tabStaffDrafts],
        } : null,
      });
      initial = current();

      // ── Live preview ──────────────────────────────────────────────────
      const paint = () => {
        const data = collect();
        $('#pv-title', main)!.textContent = data.title || 'Untitled';
        $('#pv-artist', main)!.textContent = data.artist ?? '';
        paintAlphaTrackManager();
        updateGridLimit();
        let previewContent = data.content ?? '';
        let visualError = '';
        if (gridDirty) {
          try {
            previewContent = withGridScore(previewContent);
          } catch (error) {
            visualError = error instanceof Error ? `Visual score: ${error.message}` : 'Visual score preview failed.';
          }
        }
        gridPreviewError.textContent = visualError;
        previewPlayerButton.textContent = previewPlayer ? 'Disable playback' : 'Enable playback';
        previewPlayerButton.setAttribute('aria-pressed', String(previewPlayer));
        preview?.destroy();
        preview = mountSheet($('#preview', main)!, previewContent, data.content_format ?? 'chordpro', {
          player: previewPlayer,
          instrument: data.instrument,
          ...(alphaTexPreviewTrack ? { alphaTexTrack: alphaTexPreviewTrack } : {}),
          onAlphaTexTrackChange: (blockIndex, trackIndex) => {
            alphaTexPreviewTrack = { blockIndex, trackIndex };
            paintAlphaTrackManager();
          },
        });
        $('#preview-errors', main)!.textContent = [
          preview.errors.length ? `⚠ ${preview.errors.length} parse error(s)` : '',
          visualError,
        ].filter(Boolean).join(' · ');
        const slugPreview = slugify(data.slug || `${data.title}${data.artist ? ` ${data.artist}` : ''}`);
        $('#slug-preview', main)!.textContent = slugPreview;
        $('#dirty', main)!.hidden = current() === initial;
        ($('[data-act="convert"]', main) as HTMLElement).hidden = data.content_format === 'chordpro';
      };
      const paintSoon = debounce(paint, 350);
      form.addEventListener('input', paintSoon);
      form.addEventListener('change', paintSoon);
      alphaTrackManager.addEventListener('input', (event) => {
        const target = event.target as HTMLElement;
        const sourceInput = target.closest<HTMLTextAreaElement>('[data-alpha-track-source-input]');
        if (sourceInput) {
          event.stopPropagation();
          const details = sourceInput.closest<HTMLElement>('[data-alpha-track-source]');
          const blockIndex = Number(details?.dataset.blockIndex);
          const trackIndex = Number(details?.dataset.trackIndex);
          alphaTexTrackDrafts.set(trackDraftKey(blockIndex, trackIndex), {
            blockIndex,
            trackIndex,
            source: sourceInput.value,
          });
          $('[data-alpha-track-source-state]', details!)!.textContent = 'Unsaved edits';
          $('#dirty', main)!.hidden = current() === initial;
          return;
        }
        if (target.closest('[data-alpha-track-name], [data-alpha-track-new-name]')) {
          event.stopPropagation();
        }
      });
      alphaTrackManager.addEventListener('change', (event) => {
        const target = event.target as HTMLElement;
        if (target.closest('[data-alpha-track-source-input]')) {
          event.stopPropagation();
          return;
        }
        if (target.matches('[data-alpha-track-new-instrument]')) {
          event.stopPropagation();
          return;
        }
        if (target.matches('[data-alpha-track-block]')) {
          event.stopPropagation();
          if (gridDirty && alphaTexGridTarget) {
            alphaTrackBlockSelect.value = String(selectedAlphaTexBlock);
            toast('Apply the visual track edits before switching scores', 'error');
            return;
          }
          alphaTexGridTarget = null;
          gridLabel.disabled = false;
          if (!commitAlphaTexTrackDrafts()) {
            alphaTrackBlockSelect.value = String(selectedAlphaTexBlock);
            return;
          }
          selectedAlphaTexBlock = Number(alphaTrackBlockSelect.value);
          paintAlphaTrackManager();
          return;
        }
        const nameInput = target.closest<HTMLInputElement>('[data-alpha-track-name]');
        if (!nameInput) return;
        event.stopPropagation();
        if (!commitAlphaTexTrackDrafts()) return;
        const block = alphaTexBlocks()[selectedAlphaTexBlock];
        if (!block) return;
        const updatedSource = renameAlphaTexTrack(block.source, Number(nameInput.dataset.trackIndex), nameInput.value);
        if (updatedSource === block.source) return;
        content.value = replaceAlphaTexBlockSource(content.value, selectedAlphaTexBlock, updatedSource);
        content.dispatchEvent(new Event('input', { bubbles: true }));
        toast('AlphaTex track renamed', 'ok');
      });
      paint();

      f('artist_id').addEventListener('change', () => {
        const artistId = f('artist_id').value;
        const albumSelect = form.elements.namedItem('album_id') as HTMLSelectElement;
        const selectedAlbumId = albumSelect.value;
        albumSelect.replaceChildren(new Option('No album', ''));
        for (const album of albums.filter((entry) => String(entry.artist_id) === artistId)) {
          albumSelect.add(new Option(album.title, String(album.id)));
        }
        if ([...albumSelect.options].some((option) => option.value === selectedAlbumId)) albumSelect.value = selectedAlbumId;
        else albumSelect.value = '';
        paintSoon();
      });
      f('instrument').addEventListener('change', () => {
        const instrument = f('instrument').value as SongInstrument;
        const tuning = f('tuning');
        const datalist = $('#tuning-list', form)!;
        datalist.replaceChildren(...TUNINGS[instrument].map((value) => new Option(value, value)));
        if (instrument === 'ukulele' && !/ukulele/i.test(tuning.value)) tuning.value = TUNINGS.ukulele[0]!;
        if (instrument === 'guitar' && /ukulele/i.test(tuning.value)) tuning.value = TUNINGS.guitar[0]!;
        paintSoon();
      });
      alphaInstrumentSelect.addEventListener('change', () => {
        if (alphaTexGridTarget && gridDirty) {
          alphaInstrumentSelect.value = tabGridInstrument;
          toast('Apply the visual track edits before changing instrument', 'error');
          return;
        }
        alphaTexGridTarget = null;
        gridLabel.disabled = false;
        tabGridDrafts.set(tabGridInstrument, tabGridBeats);
        tabGridDirtyDrafts.set(tabGridInstrument, gridDirty);
        tabTuningDrafts.set(tabGridInstrument, gridTuning.value);
        tabLyricsDrafts.set(tabGridInstrument, gridLyrics.value);
        tabLabelDrafts.set(tabGridInstrument, gridLabel.value);
        tabStaffDrafts.set(tabGridInstrument, tabsOnly.checked);
        tabGridInstrument = alphaInstrumentSelect.value as SongInstrument;
        const segment = alphaTexFor(tabGridInstrument);
        tabGridBeats = tabGridDrafts.get(tabGridInstrument) ?? initialTabGrid(alphaTexForGrid(tabGridInstrument), tabGridInstrument);
        gridDirty = tabGridDirtyDrafts.get(tabGridInstrument) ?? false;
        tabGridDrafts.set(tabGridInstrument, tabGridBeats);
        gridTuning.value = tabTuningDrafts.get(tabGridInstrument) ?? defaultAlphaTuning(tabGridInstrument);
        tabTuningDrafts.set(tabGridInstrument, gridTuning.value);
        gridMeterSelect.value = tabMeterDrafts.get(tabGridInstrument) ?? alphaTexTimeSignature(segment?.source ?? '');
        tabMeterDrafts.set(tabGridInstrument, gridMeterSelect.value);
        gridLabel.value = tabLabelDrafts.get(tabGridInstrument)
          ?? segment?.label.replace(/^(?:guitar|ukulele)\s*:\s*/i, '')
          ?? 'Tab';
        tabLabelDrafts.set(tabGridInstrument, gridLabel.value);
        gridLyrics.value = tabLyricsDrafts.get(tabGridInstrument) ?? extractAlphaTexLyrics(segment?.source ?? '');
        tabLyricsDrafts.set(tabGridInstrument, gridLyrics.value);
        tabsOnly.checked = tabStaffDrafts.get(tabGridInstrument)
          ?? hasTabsOnlyAlphaTex(content.value, tabGridInstrument, songInstrument);
        tabStaffDrafts.set(tabGridInstrument, tabsOnly.checked);
        paintTabGrid();
        paintSoon();
      });
      gridModeSelect.addEventListener('change', () => {
        const nextMode = gridModeSelect.value as typeof visualMode;
        if (alphaTexGridTarget && gridDirty && nextMode !== 'fretboard') {
          gridModeSelect.value = 'fretboard';
          toast('Apply the visual track edits before changing entry mode', 'error');
          return;
        }
        visualMode = nextMode;
        if (visualMode !== 'fretboard') {
          alphaTexGridTarget = null;
          gridLabel.disabled = false;
          gridLabel.value = visualMode === 'pitched' ? 'Pitched Track' : 'Drums';
        } else {
          gridLabel.value = alphaTexFor(tabGridInstrument)?.label.replace(/^(?:guitar|ukulele)\s*:\s*/i, '') || 'Tab';
        }
        markGridDirty();
        paintTabGrid();
        paintSoon();
      });
      gridMeterSelect.addEventListener('change', () => {
        tabMeterDrafts.set(tabGridInstrument, gridMeterSelect.value);
        markGridDirty();
        paintTabGrid();
        paintSoon();
      });
      gridMeterSelect.addEventListener('input', () => {
        tabMeterDrafts.set(tabGridInstrument, gridMeterSelect.value);
        markGridDirty();
        paintSoon();
      });
      gridLabel.addEventListener('input', () => {
        if (visualMode === 'fretboard' && !alphaTexGridTarget) {
          const updatedContent = renameAlphaTexBlock(content.value, gridLabel.value, tabGridInstrument, songInstrument);
          if (updatedContent !== content.value) content.value = updatedContent;
        }
        markGridDirty();
        paintSoon();
      });
      gridLyrics.addEventListener('input', () => {
        tabLyricsDrafts.set(tabGridInstrument, gridLyrics.value);
        markGridDirty();
        paintSoon();
      });
      gridTuning.addEventListener('input', () => {
        tabTuningDrafts.set(tabGridInstrument, gridTuning.value);
        markGridDirty();
        paintSoon();
      });
      tabGrid.addEventListener('input', (event) => {
        const target = event.target as HTMLElement;
        const fret = target.closest<HTMLInputElement>('[data-grid-fret]');
        const note = target.closest<HTMLInputElement>('[data-grid-event]');
        const rest = target.closest<HTMLInputElement>('[data-grid-rest]');
        if (fret) tabGridBeats[Number(fret.dataset.gridFret)]!.frets[Number(fret.dataset.gridString)] = fret.value;
        if (note) {
          const beat = tabGridBeats[Number(note.dataset.gridEvent)]!;
          if (visualMode === 'pitched') beat.pitch = note.value;
          else beat.articulation = note.value;
        }
        if (rest) tabGridBeats[Number(rest.dataset.gridRest)]!.rest = rest.checked;
        markGridDirty();
        tabGridDrafts.set(tabGridInstrument, tabGridBeats);
        paintSoon();
      });
      tabGrid.addEventListener('focusin', (event) => {
        const input = (event.target as HTMLElement).closest<HTMLInputElement>('[data-grid-event]');
        if (!input) return;
        activeGridBeatIndex = Number(input.dataset.gridEvent);
        pitchStatus.textContent = `Selected beat ${activeGridBeatIndex + 1}.`;
      });
      tabGrid.addEventListener('change', (event) => {
        const target = event.target as HTMLElement;
        const duration = target.closest<HTMLSelectElement>('[data-grid-duration]');
        const effect = target.closest<HTMLSelectElement>('[data-grid-effect]');
        const tie = target.closest<HTMLSelectElement>('[data-grid-tie]');
        if (duration) tabGridBeats[Number(duration.dataset.gridDuration)]!.duration = Number(duration.value);
        if (effect) tabGridBeats[Number(effect.dataset.gridEffect)]!.effect = effect.value;
        if (tie) tabGridBeats[Number(tie.dataset.gridTie)]!.tie = tie.value === 'tie';
        if (duration || effect || tie) {
          markGridDirty();
          tabGridDrafts.set(tabGridInstrument, tabGridBeats);
        }
        paintSoon();
      });
      tabsOnly.addEventListener('change', () => {
        tabStaffDrafts.set(tabGridInstrument, tabsOnly.checked);
        content.value = setAlphaTexStaffMode(content.value, tabsOnly.checked, tabGridInstrument, songInstrument);
        markGridDirty();
        content.dispatchEvent(new Event('input', { bubbles: true }));
      });

      // ── Snippets & tools ──────────────────────────────────────────────
      const insert = (text: string, cursor?: number) => {
        const { selectionStart: a, selectionEnd: b, value } = content;
        let t = text;
        // Wrap selection with chord brackets: select "G" and click [Chord] → "[G]"
        if (text === '[]' && a !== b) t = `[${value.slice(a, b)}]`;
        content.setRangeText(t, a, b, 'end');
        if (cursor !== undefined && !(text === '[]' && a !== b)) content.selectionStart = content.selectionEnd = a + cursor;
        content.focus();
        paintSoon();
      };
      main.addEventListener('click', async (e) => {
        const t = e.target as Element;
        const beatButton = t.closest<HTMLButtonElement>('[data-tab-beat]');
        if (beatButton) {
          if (beatButton.dataset.tabBeat === 'add' && tabGridBeats.length < MAX_TAB_BEATS) {
            tabGridBeats.push({ duration: 4, frets: Array.from({ length: tabStringNames(tabGridInstrument).length }, () => '') });
          } else if (beatButton.dataset.tabBeat === 'remove' && tabGridBeats.length > 1) {
            tabGridBeats.pop();
          } else if (beatButton.dataset.tabBeat === 'remove-at' && tabGridBeats.length > 1) {
            tabGridBeats.splice(Number(beatButton.dataset.beatIndex), 1);
          }
          markGridDirty();
          tabGridDrafts.set(tabGridInstrument, tabGridBeats);
          paintTabGrid();
          paintSoon();
          return;
        }
        if (t.closest('[data-preview-player]')) {
          previewPlayer = !previewPlayer;
          paint();
          return;
        }
        if (t.closest('[data-act="add-grid-pitch"]')) {
          if (activeGridBeatIndex === null || !tabGridBeats[activeGridBeatIndex]) {
            toast('Select a pitched-note field before inserting a note', 'error');
            return;
          }
          const beat = tabGridBeats[activeGridBeatIndex]!;
          beat.pitch = [beat.pitch?.trim(), pitchPreset.value].filter(Boolean).join(' ');
          beat.rest = false;
          const pitchInput = $(`[data-grid-event="${activeGridBeatIndex}"]`, tabGrid) as HTMLInputElement | null;
          if (pitchInput) {
            pitchInput.value = beat.pitch;
            pitchInput.focus();
          }
          markGridDirty();
          paintSoon();
          return;
        }
        if (t.closest('[data-act="export-gp"]')) {
          try {
            let source: string | undefined;
            if (gridDirty) {
              const exportContent = withGridScore(content.value);
              const exportBlocks = splitSegments(exportContent).filter((segment) => segment.type === 'alphatex');
              if (alphaTexGridTarget) source = exportBlocks[alphaTexGridTarget.blockIndex]?.source;
              else if (visualMode === 'fretboard') {
                source = alphaTexForInstrument(exportContent, tabGridInstrument, songInstrument)?.source;
              } else {
                source = exportBlocks.find((block) => block.label === gridLabel.value)?.source;
              }
            } else {
              source = alphaTexBlocks()[selectedAlphaTexBlock]?.source ?? alphaTexFor(tabGridInstrument)?.source;
            }
            if (!source) throw new Error('Add or import an AlphaTex score before exporting.');
            const bytes = await exportGuitarPro(source);
            const arrayBuffer = new ArrayBuffer(bytes.byteLength);
            new Uint8Array(arrayBuffer).set(bytes);
            const blob = new Blob([arrayBuffer], { type: 'application/octet-stream' });
            const href = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = href;
            link.download = `${slugify(f('slug').value || f('title').value || 'song') || 'song'}.gp`;
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(href), 1000);
            toast('Guitar Pro 7 file exported', 'ok');
          } catch (error) {
            toast(error instanceof Error ? error.message : 'Guitar Pro export failed', 'error');
          }
          return;
        }
        if (t.closest('[data-act="preview-alpha-track"]')) {
          if (!commitAlphaTexTrackDrafts()) return;
          const trackButton = t.closest<HTMLButtonElement>('[data-act="preview-alpha-track"]')!;
          alphaTexPreviewTrack = {
            blockIndex: selectedAlphaTexBlock,
            trackIndex: Number(trackButton.dataset.trackIndex),
          };
          paint();
          return;
        }
        if (t.closest('[data-act="preview-all-alpha-tracks"]')) {
          if (!commitAlphaTexTrackDrafts()) return;
          alphaTexPreviewTrack = { blockIndex: selectedAlphaTexBlock, trackIndex: 'all' };
          paint();
          return;
        }
        if (t.closest('[data-act="edit-alpha-track-visually"]')) {
          if (!commitAlphaTexTrackDrafts()) return;
          const button = t.closest<HTMLButtonElement>('[data-act="edit-alpha-track-visually"]')!;
          const block = alphaTexBlocks()[selectedAlphaTexBlock];
          const trackIndex = Number(button.dataset.trackIndex);
          const track = block && parseAlphaTexTracks(block.source).find((entry) => entry.index === trackIndex);
          if (!block || !track) {
            toast('The selected AlphaTex track is no longer available', 'error');
            return;
          }
          const trackSource = block.source.slice(track.bodyStart, track.bodyEnd);
          if (alphaTexTabEventCount(trackSource) > MAX_TAB_BEATS) {
            toast(`The visual grid supports up to ${MAX_TAB_BEATS} events per track. Use the notation editor for longer tracks.`, 'error');
            return;
          }
          tabGridInstrument = button.dataset.trackInstrument as SongInstrument;
          alphaInstrumentSelect.value = tabGridInstrument;
          gridTuning.value = /\\tuning\s*\(([^)]*)\)/i.exec(trackSource)?.[1]?.trim()
            ?? /\\tuning\s*\(([^)]*)\)/i.exec(block.source)?.[1]?.trim()
            ?? defaultAlphaTuning(tabGridInstrument);
          tabTuningDrafts.set(tabGridInstrument, gridTuning.value);
          visualMode = 'fretboard';
          gridModeSelect.value = visualMode;
          alphaTexGridTarget = { blockIndex: selectedAlphaTexBlock, trackIndex };
          alphaTexPreviewTrack = alphaTexGridTarget;
          gridLabel.value = track.name;
          gridLabel.disabled = true;
          gridMeterSelect.value = alphaTexTimeSignature(block.source);
          tabMeterDrafts.set(tabGridInstrument, gridMeterSelect.value);
          gridLyrics.value = extractAlphaTexLyrics(block.source);
          tabLyricsDrafts.set(tabGridInstrument, gridLyrics.value);
          tabGridBeats = parseAlphaTexTab(trackSource, tabStringNames(tabGridInstrument).length);
          tabGridDrafts.set(tabGridInstrument, tabGridBeats);
          tabGridDirtyDrafts.set(tabGridInstrument, false);
          gridDirty = false;
          tabsOnly.checked = hasTabsOnlyAlphaTex(block.source, tabGridInstrument, songInstrument);
          paintTabGrid();
          paint();
          $('[data-alpha-grid]', main)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          toast(`Loaded ${track.name} into the visual editor`, 'ok');
          return;
        }
        if (t.closest('[data-act="apply-alpha-track-source"]')) {
          if (!commitAlphaTexTrackDrafts()) return;
          return;
        }
        if (t.closest('[data-act="add-alpha-track"]')) {
          if (!commitAlphaTexTrackDrafts()) return;
          const block = alphaTexBlocks()[selectedAlphaTexBlock];
          if (!block) {
            toast('Add an AlphaTex score before adding tracks', 'error');
            return;
          }
          if (!alphaTrackNewName.value.trim()) {
            toast('Enter a name for the new track', 'error');
            alphaTrackNewName.focus();
            return;
          }
          const trackIndex = parseAlphaTexTracks(block.source).length;
          const updatedSource = appendAlphaTexTrack(
            block.source,
            alphaTrackNewName.value,
            alphaTrackNewInstrument.value as SongInstrument,
          );
          content.value = replaceAlphaTexBlockSource(content.value, selectedAlphaTexBlock, updatedSource);
          alphaTrackNewName.value = '';
          alphaTexPreviewTrack = { blockIndex: selectedAlphaTexBlock, trackIndex };
          content.dispatchEvent(new Event('input', { bubbles: true }));
          toast('AlphaTex track added', 'ok');
          return;
        }
        if (t.closest('[data-act="remove-alpha-track"]')) {
          if (!commitAlphaTexTrackDrafts()) return;
          const removeButton = t.closest<HTMLButtonElement>('[data-act="remove-alpha-track"]')!;
          const block = alphaTexBlocks()[selectedAlphaTexBlock];
          const trackIndex = Number(removeButton.dataset.trackIndex);
          const track = block && parseAlphaTexTracks(block.source).find((entry) => entry.index === trackIndex);
          if (!block || !track || removeButton.disabled) return;
          if (gridDirty && alphaTexGridTarget?.blockIndex === selectedAlphaTexBlock
            && alphaTexGridTarget.trackIndex === trackIndex) {
            toast('Apply the visual track edits before removing this track', 'error');
            return;
          }
          if (!(await confirmDialog({
            title: 'Remove AlphaTex track?',
            message: `“${track.name}” and its notation will be removed from this score.`,
            confirm: 'Remove track',
            danger: true,
          }))) return;
          const updatedSource = removeAlphaTexTrack(block.source, trackIndex);
          content.value = replaceAlphaTexBlockSource(content.value, selectedAlphaTexBlock, updatedSource);
          if (alphaTexPreviewTrack?.blockIndex === selectedAlphaTexBlock) {
            if (alphaTexPreviewTrack.trackIndex === trackIndex) alphaTexPreviewTrack = null;
            else if (typeof alphaTexPreviewTrack.trackIndex === 'number' && alphaTexPreviewTrack.trackIndex > trackIndex) {
              alphaTexPreviewTrack.trackIndex--;
            }
          }
          if (alphaTexGridTarget?.blockIndex === selectedAlphaTexBlock) {
            if (alphaTexGridTarget.trackIndex === trackIndex) {
              alphaTexGridTarget = null;
              gridLabel.disabled = false;
            } else if (alphaTexGridTarget.trackIndex > trackIndex) {
              alphaTexGridTarget.trackIndex--;
            }
          }
          content.dispatchEvent(new Event('input', { bubbles: true }));
          toast('AlphaTex track removed', 'ok');
          return;
        }
        if (t.closest('[data-act="apply-tab-grid"]')) {
          try {
            content.value = withGridScore(content.value);
            const updatedBlocks = alphaTexBlocks();
            const selectedBlock = alphaTexGridTarget?.blockIndex ?? updatedBlocks.findIndex((block) => visualMode === 'fretboard'
              ? alphaTexLabelInstrument(block.label) === tabGridInstrument
                || alphaTexInstrument(block.source, block.label, songInstrument) === tabGridInstrument
              : block.label === gridLabel.value);
            if (selectedBlock >= 0) selectedAlphaTexBlock = selectedBlock;
            alphaTexPreviewTrack = alphaTexGridTarget
              ? { blockIndex: alphaTexGridTarget.blockIndex, trackIndex: alphaTexGridTarget.trackIndex }
              : null;
            gridDirty = false;
            tabGridDirtyDrafts.set(tabGridInstrument, false);
            content.dispatchEvent(new Event('input', { bubbles: true }));
            toast('Score applied to song', 'ok');
          } catch (error) {
            toast(error instanceof Error ? error.message : 'Could not apply score', 'error');
          }
          return;
        }
        const snip = t.closest<HTMLElement>('[data-snippet]');
        if (snip) {
          const s = SNIPPETS[snip.dataset.snippet!]!;
          insert(s.text, s.cursor);
          return;
        }
        const pane = t.closest<HTMLElement>('[data-pane]');
        if (pane) {
          if (pane.dataset.pane === 'preview' && !commitAlphaTexTrackDrafts()) return;
          $$('[data-pane]', main).forEach((b) => b.classList.toggle('is-on', b === pane));
          $('.editor-grid', main)!.dataset.paneActive = pane.dataset.pane!;
          if (pane.dataset.pane === 'preview') paint();
          return;
        }
        if (t.closest('[data-act="convert"]')) {
          const fmt = f('content_format').value as ContentFormat;
          const parser = fmt === 'ultimate_guitar' ? new UltimateGuitarParser() : new ChordsOverWordsParser();
          const out = splitSegments(content.value).map((seg) => {
            if (seg.type === 'text') return new ChordProFormatter().format(parser.parse(seg.source)).trim();
            const tag = seg.type === 'tab' ? 'tab' : 'alphatex';
            return `{start_of_${tag}${seg.label ? `: ${seg.label}` : ''}}\n${seg.source}\n{end_of_${tag}}`;
          });
          content.value = out.join('\n\n') + '\n';
          f('content_format').value = 'chordpro';
          paint();
          toast('Converted to ChordPro', 'ok');
          return;
        }
        const restoreButton = t.closest<HTMLElement>('[data-act="restore"]');
        if (restoreButton && id) {
          if (!window.confirm('Restore this earlier version? The current song will be added to revision history.')) return;
          await api.admin.restoreRevision(id, Number(restoreButton.dataset.revision));
          saving = true;
          toast('Revision restored', 'ok');
          navigate(`/admin/posts/${id}`, true);
          return;
        }
        if (t.closest('[data-act="delete"]') && id) {
          const ok = await confirmDialog({ title: 'Delete song?', message: `“${post.title}” will be permanently deleted.`, confirm: 'Delete', danger: true });
          if (!ok) return;
          await api.admin.deletePost(id);
          saving = true;
          toast('Song deleted', 'ok');
          navigate('/admin/posts', true);
        }
      });

      main.addEventListener('change', async (event) => {
        const input = (event.target as HTMLElement).closest<HTMLInputElement>('[data-act="album-art"], [data-act="import"]');
        const file = input?.files?.[0];
        if (!input || !file) return;
        input.value = '';
        try {
          if (input.dataset.act === 'album-art') {
            const uploaded = await api.admin.uploadAlbumArt(file);
            f('album_art_key').value = uploaded.key;
            setHTML($('#album-art-preview', main)!, html`<img class="album-art-preview" src="${uploaded.url}" alt="Album art preview" />`);
            initial = current();
            toast('Album art uploaded', 'ok');
          } else if (/\.(?:cho|pro|txt)$/i.test(file.name)) {
            if (file.size > 200_000) throw new Error('Text import must be 200 KB or smaller');
            content.value = await file.text();
            f('content_format').value = 'chordpro';
            paint();
            toast('Song text imported', 'ok');
          } else {
            if (file.size > 5 * 1024 * 1024) throw new Error('Guitar Pro files must be 5 MB or smaller');
            const alphaTex = await importGuitarPro(file);
            content.value = `{start_of_alphatex: ${file.name.replace(/[{}]/g, '').replace(/\.[^.]+$/, '')}}\n${alphaTex}\n{end_of_alphatex}\n`;
            f('content_format').value = 'chordpro';
            paint();
            toast('Guitar Pro file imported', 'ok');
          }
        } catch (err) {
          toast(err instanceof Error ? err.message : 'Import failed', 'error');
        }
      });

      const commentsBox = $('[data-admin-comments]', main) as HTMLDetailsElement | null;
      if (id && commentsBox) {
        const commentsStatus = $('[data-comments-status]', commentsBox)!;
        const commentsCount = $('[data-comments-count]', commentsBox)!;
        const commentsList = $('[data-comments-list]', commentsBox)!;
        const commentsPages = $('[data-comments-pages]', commentsBox)!;
        const pageLabel = $('[data-comments-page-label]', commentsBox)!;
        let commentsPage = 1;
        let commentsRequest = 0;
        let commentsLoaded = false;

        const loadComments = async (page: number) => {
          const requestNumber = ++commentsRequest;
          commentsStatus.textContent = 'Loading comments…';
          try {
            const result = await api.admin.comments(id, page);
            if (requestNumber !== commentsRequest) return;
            if (page > result.totalPages) {
              await loadComments(result.totalPages);
              return;
            }
            commentsPage = result.page;
            commentsLoaded = true;
            commentsCount.textContent = `(${result.total})`;
            commentsStatus.textContent = result.total ? '' : 'No comments yet.';
            setHTML(
              commentsList,
              result.items.length
                ? html`<ul class="admin-comment-list">${result.items.map((comment: SongComment) => html`
                    <li class="admin-comment" data-comment-item="${comment.id}">
                      <div class="admin-comment-meta">
                        <strong>${comment.nickname}</strong>
                        <time datetime="${comment.created_at}">${formatDate(comment.created_at)}</time>
                      </div>
                      <label class="field"><span>Nickname</span><input data-comment-nickname value="${comment.nickname}" maxlength="40" required /></label>
                      <label class="field"><span>Comment</span><textarea data-comment-content rows="3" maxlength="2000" required>${comment.content}</textarea></label>
                      <div class="row-actions">
                        <button type="button" class="btn btn-ghost btn-sm" data-comment-save="${comment.id}">Save changes</button>
                        <button type="button" class="btn btn-danger btn-sm" data-comment-delete="${comment.id}">Delete</button>
                      </div>
                    </li>`)}
                  </ul>`
                : html``,
            );
            commentsPages.hidden = result.totalPages <= 1;
            pageLabel.textContent = `Page ${result.page} of ${result.totalPages}`;
            $('[data-comments-page="prev"]', commentsPages)!.toggleAttribute('disabled', result.page <= 1);
            $('[data-comments-page="next"]', commentsPages)!.toggleAttribute('disabled', result.page >= result.totalPages);
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) handleAdminError(error);
            commentsStatus.textContent = error instanceof Error ? error.message : 'Could not load comments.';
          }
        };

        const onCommentsToggle = () => {
          if (commentsBox.open && !commentsLoaded) void loadComments(1);
        };
        const stopCommentEditorEvent = (event: Event) => event.stopPropagation();
        const onCommentsKeydown = (event: KeyboardEvent) => {
          if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
        };
        const onCommentsClick = async (event: Event) => {
          const target = event.target as Element;
          const pageButton = target.closest<HTMLButtonElement>('[data-comments-page]');
          if (pageButton && !pageButton.disabled) {
            void loadComments(commentsPage + (pageButton.dataset.commentsPage === 'next' ? 1 : -1));
            return;
          }

          const saveButton = target.closest<HTMLButtonElement>('[data-comment-save]');
          if (saveButton) {
            const item = saveButton.closest<HTMLElement>('[data-comment-item]')!;
            const nickname = ($('[data-comment-nickname]', item) as HTMLInputElement).value.trim();
            const content = ($('[data-comment-content]', item) as HTMLTextAreaElement).value.trim();
            if (!nickname || !content) {
              toast('Nickname and comment are required', 'error');
              return;
            }
            saveButton.disabled = true;
            try {
              await api.admin.updateComment(id, Number(saveButton.dataset.commentSave), nickname, content);
              toast('Comment updated', 'ok');
              void loadComments(commentsPage);
            } catch (error) {
              if (error instanceof ApiError && error.status === 401) handleAdminError(error);
              toast(error instanceof Error ? error.message : 'Could not update comment', 'error');
            } finally {
              saveButton.disabled = false;
            }
            return;
          }

          const deleteButton = target.closest<HTMLButtonElement>('[data-comment-delete]');
          if (deleteButton) {
            if (!(await confirmDialog({
              title: 'Delete comment?',
              message: 'This comment will be permanently deleted.',
              confirm: 'Delete',
              danger: true,
            }))) return;
            deleteButton.disabled = true;
            try {
              await api.admin.deleteComment(id, Number(deleteButton.dataset.commentDelete));
              toast('Comment deleted', 'ok');
              void loadComments(commentsPage);
            } catch (error) {
              if (error instanceof ApiError && error.status === 401) handleAdminError(error);
              toast(error instanceof Error ? error.message : 'Could not delete comment', 'error');
            } finally {
              deleteButton.disabled = false;
            }
          }
        };

        commentsBox.addEventListener('toggle', onCommentsToggle);
        commentsBox.addEventListener('click', onCommentsClick);
        commentsBox.addEventListener('input', stopCommentEditorEvent);
        commentsBox.addEventListener('change', stopCommentEditorEvent);
        commentsBox.addEventListener('keydown', onCommentsKeydown);
        cleanups.push(
          () => commentsBox.removeEventListener('toggle', onCommentsToggle),
          () => commentsBox.removeEventListener('click', onCommentsClick),
          () => commentsBox.removeEventListener('input', stopCommentEditorEvent),
          () => commentsBox.removeEventListener('change', stopCommentEditorEvent),
          () => commentsBox.removeEventListener('keydown', onCommentsKeydown),
        );
      }

      // ── Save ──────────────────────────────────────────────────────────
      const save = async (status: string, thenView = false) => {
        $$('.field-error', main).forEach((el) => (el.textContent = ''));
        const data = collect(status);
        if (!data.title.trim()) {
          $('[data-for="title"]', main)!.textContent = 'Title is required';
          f('title').focus();
          return;
        }
        const buttons = $$('button[type="submit"]', main) as HTMLButtonElement[];
        buttons.forEach((b) => (b.disabled = true));
        try {
          saving = true;
          const saved = id ? await api.admin.updatePost(id, data) : await api.admin.createPost(data);
          initial = current();
          toast(status === 'published' ? 'Song set active' : 'Draft saved', 'ok');
          if (thenView && saved.status === 'published') navigate(`/song/${saved.slug}`);
          else navigate(`/admin/posts/${saved.id}`, true);
        } catch (err) {
          saving = false;
          if (err instanceof ApiError && err.details) {
            for (const [k, v] of Object.entries(err.details)) {
              const el = $(`[data-for="${k}"]`, main);
              if (el) el.textContent = v;
            }
            const meta = $('.meta-box', main) as HTMLDetailsElement;
            if (Object.keys(err.details).some((k) => !['title', 'category_id', 'content'].includes(k))) meta.open = true;
          }
          if (err instanceof ApiError && err.status === 401) handleAdminError(err);
          toast(err instanceof Error ? err.message : 'Save failed', 'error');
        } finally {
          buttons.forEach((b) => (b.disabled = false));
        }
      };
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const status = ((e as SubmitEvent).submitter as HTMLButtonElement | null)?.dataset.status ?? post.status ?? 'draft';
        void save(status);
      });
      const onKey = (e: KeyboardEvent) => {
        if ((e.target as Element).closest('[data-admin-comments]')) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          void save(post.status ?? 'draft');
        } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          void save('published', true);
        }
      };
      document.addEventListener('keydown', onKey);
      cleanups.push(() => document.removeEventListener('keydown', onKey));
      if (!id) f('title').focus();
    },
  };
}
