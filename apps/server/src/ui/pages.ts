import { renderLayout } from './layout';
import { whisperLanguages } from '../lib/whisperLanguages';
import { withBasePath } from '../lib/url';

const nameForLang = (code: string): string => {
  return whisperLanguages.find((lang) => lang.code === code)?.name ?? code.toUpperCase();
};

const renderLanguagePills = (pillCodes: string[]): string => {
  return pillCodes
    .map((code) => `<button type="button" class="lang-pill" data-lang="${code}">${nameForLang(code)}</button>`)
    .join('');
};

const renderLanguageOptions = (selectedCode = 'auto'): string => {
  const selected = (selectedCode || 'auto').toLowerCase();
  return [
    `<option value="auto"${selected === 'auto' ? ' selected' : ''}>auto - detect automatically</option>`,
    ...whisperLanguages.map((lang) => {
      const isSelected = lang.code === selected ? ' selected' : '';
      return `<option value="${lang.code}"${isSelected}>${lang.code} - ${lang.name}</option>`;
    })
  ].join('');
};

export const listPage = (defaultModel: string, basePath: string, languagePills: string[]): string => {
  return renderLayout(
    'Entries',
    `
    <section class="panel">
      <h1>New Entry</h1>
      <form id="entry-form" class="stack">
        <div class="stack">
          <label>Language quick select</label>
          <div class="row" id="language-pills">
            ${renderLanguagePills(languagePills)}
          </div>
        </div>
        <label>All languages
          <select id="language">
            ${renderLanguageOptions('auto')}
          </select>
        </label>
        <div class="row">
          <strong>Location:</strong>
          <span id="location-text" class="muted">Detecting...</span>
          <button type="button" id="location-retry">Retry location</button>
        </div>

        <details id="more-options">
          <summary>More options</summary>
          <div class="stack">
            <label>Transcription model
              <select id="model" data-default-model="${defaultModel || 'base'}">
                <option value="">Loading models...</option>
              </select>
            </label>
            <label>Title <input type="text" id="title" placeholder="Optional title" /></label>
            <label>Tags (comma-separated) <input type="text" id="tags" placeholder="work,ideas" /></label>
            <label>Recorded at <input type="datetime-local" id="recordedAt" /></label>
          </div>
        </details>

        <fieldset class="stack">
          <legend>Record in browser</legend>
          <div class="row">
            <button type="button" id="record-btn">Start recording</button>
            <button type="button" id="stop-btn" disabled>Stop</button>
            <audio id="preview" controls></audio>
          </div>
        </fieldset>

        <label>Or upload audio file <input type="file" id="file" accept="audio/*" /></label>
        <div class="row">
          <button type="submit">Create entry</button>
          <button type="reset" id="entry-reset">Reset form</button>
        </div>
      </form>
      <p id="create-status"></p>
    </section>

    <section class="panel">
      <h1>Entries</h1>
      <form id="filters" class="row">
        <input type="search" id="q" placeholder="Search transcript text" />
        <select id="status">
          <option value="">All statuses</option>
          <option value="uploaded">uploaded</option>
          <option value="queued">queued</option>
          <option value="running">running</option>
          <option value="done">done</option>
          <option value="failed">failed</option>
        </select>
        <button type="submit">Apply</button>
      </form>
      <div id="entries"></div>
    </section>
  `,
    basePath,
    ['/static/list.js']
  );
};

export const detailPage = (entryId: string, basePath: string, defaultModel: string, languagePills: string[]): string => {
  return renderLayout(
    `Entry ${entryId}`,
    `
    <section class="panel">
      <div class="row">
        <a href="${withBasePath(basePath, '/entries')}">Back to Entries</a>
      </div>
      <h1>Entry ${entryId}</h1>
      <p id="edit-status"></p>

      <form id="edit-form" class="stack">
        <div class="stack">
          <label>Language quick select</label>
          <div class="row" id="language-pills">
            ${renderLanguagePills(languagePills)}
          </div>
        </div>
        <label>All languages
          <select id="language">
            ${renderLanguageOptions('auto')}
          </select>
        </label>
        <details id="more-options">
          <summary>More options</summary>
          <div class="stack">
            <label>Transcription model
              <select id="model" data-default-model="${defaultModel || 'base'}">
                <option value="">Loading models...</option>
              </select>
            </label>
            <label>Title <input type="text" id="title" /></label>
            <label>Tags (comma-separated) <input type="text" id="tags" /></label>
            <label>Recorded at <input type="datetime-local" id="recordedAt" /></label>
            <label>Location <input type="text" id="location" placeholder="lat,long" /></label>
          </div>
        </details>
        <label>Transcript
          <textarea id="transcript-input" rows="12" placeholder="Transcript text"></textarea>
        </label>
        <div class="row">
          <button type="submit">Save changes</button>
          <button type="button" id="rerun-btn">Rerun transcription</button>
          <button type="button" id="delete-btn">Delete entry</button>
        </div>
      </form>

      <div id="meta"></div>

      <h2>Segments</h2>
      <ol id="segments"></ol>

      <h2>Downloads</h2>
      <ul>
        <li><a href="${withBasePath(basePath, `/api/entries/${entryId}/file/raw`)}">Raw audio</a></li>
        <li><a href="${withBasePath(basePath, `/api/entries/${entryId}/file/norm`)}">Normalized WAV</a></li>
        <li><a href="${withBasePath(basePath, `/api/entries/${entryId}/file/transcript`)}">Transcript</a></li>
        <li><a href="${withBasePath(basePath, `/api/entries/${entryId}/file/segments`)}">Segments JSON</a></li>
      </ul>
    </section>
  `,
    basePath,
    ['/static/detail.js']
  );
};
