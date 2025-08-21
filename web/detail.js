const basePath = window.__APP_BASE_PATH || '';
const withBase = (p) => `${basePath}${p}`;
const GERMAN_MODEL_ID = 'primeline/whisper-large-v3-turbo-german';
const BASE_MODEL_ID = 'base';

const pathParts = window.location.pathname.replace(/\/+$/, '').split('/');
const entryId = pathParts[pathParts.length - 1];

const editForm = document.getElementById('edit-form');
const metaEl = document.getElementById('meta');
const segmentsEl = document.getElementById('segments');
const editStatusEl = document.getElementById('edit-status');
const rerunBtn = document.getElementById('rerun-btn');
const deleteBtn = document.getElementById('delete-btn');

const titleEl = document.getElementById('title');
const languageEl = document.getElementById('language');
const modelEl = document.getElementById('model');
const tagsEl = document.getElementById('tags');
const recordedAtEl = document.getElementById('recordedAt');
const locationEl = document.getElementById('location');
const transcriptEl = document.getElementById('transcript-input');
const languagePillsEl = document.getElementById('language-pills');

let isDirty = false;
let defaultModel = modelEl.dataset.defaultModel || 'base';

const renderModelOption = (model) => {
  const suffix = model.recommendedFor ? ` (recommended for ${model.recommendedFor})` : '';
  return `<option value="${model.id}">${model.label} — ${model.description}${suffix}</option>`;
};

const setModelValue = (value) => {
  const exists = Array.from(modelEl.options).some((opt) => opt.value === value);
  if (!exists && value) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = `${value} — custom`;
    modelEl.appendChild(opt);
  }
  modelEl.value = value || defaultModel;
};

const updateLanguagePillState = () => {
  const current = languageEl.value;
  const buttons = languagePillsEl?.querySelectorAll('button[data-lang]') || [];
  buttons.forEach((button) => {
    button.classList.toggle('active', button.dataset.lang === current);
  });
};

const applyLanguageSelection = (languageCode) => {
  languageEl.value = languageCode;
  if (languageCode === 'de') {
    setModelValue(GERMAN_MODEL_ID);
  } else {
    setModelValue(BASE_MODEL_ID);
  }
  updateLanguagePillState();
};

const loadModelConfig = async (preferredValue) => {
  const res = await fetch(withBase('/api/config/models'));
  if (!res.ok) return;
  const data = await res.json();
  defaultModel = data.defaultModelId || defaultModel;
  modelEl.innerHTML = data.items.map(renderModelOption).join('');
  setModelValue(preferredValue || defaultModel);
};

const setSelectValue = (selectEl, value) => {
  const exists = Array.from(selectEl.options).some((opt) => opt.value === value);
  if (!exists && value) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = `${value} - custom`;
    selectEl.appendChild(opt);
  }
  selectEl.value = value || 'auto';
};

const toLocalDateTimeInput = (isoText) => {
  if (!isoText) return '';
  const date = new Date(isoText);
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

const stamp = (seconds) => {
  const total = Math.floor(seconds);
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
};

const formatDuration = (ms) => {
  if (typeof ms !== 'number' || Number.isNaN(ms) || ms < 0) return '-';
  const total = Math.round(ms / 1000);
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
};

const markDirty = () => {
  isDirty = true;
};

for (const el of [titleEl, languageEl, modelEl, tagsEl, recordedAtEl, locationEl, transcriptEl]) {
  el.addEventListener('input', markDirty);
}

languagePillsEl?.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const button = target.closest('button[data-lang]');
  if (!button) return;
  applyLanguageSelection(button.dataset.lang || 'auto');
  markDirty();
});

languageEl.addEventListener('change', () => {
  applyLanguageSelection(languageEl.value || 'auto');
  markDirty();
});

const loadDetail = async () => {
  const res = await fetch(withBase(`/api/entries/${entryId}`));
  if (!res.ok) return;
  const data = await res.json();
  const e = data.entry;
  const transcript = data.transcript;

  if (!isDirty) {
    titleEl.value = e.title || '';
    setSelectValue(languageEl, e.language || 'auto');
    setModelValue(e.model || defaultModel);
    tagsEl.value = e.tags || '';
    recordedAtEl.value = toLocalDateTimeInput(e.recorded_at);
    locationEl.value = e.location || '';
    transcriptEl.value = transcript?.text || '';
    updateLanguagePillState();
  }

  metaEl.innerHTML = `
    <p><strong>Status:</strong> ${e.status}</p>
    <p><strong>Created at:</strong> ${e.created_at}</p>
    <p><strong>Recorded at:</strong> ${e.recorded_at || '-'}</p>
    <p><strong>Audio duration:</strong> ${formatDuration(e.duration_ms)}</p>
    <p><strong>Processing time:</strong> ${formatDuration(e.processing_ms)}</p>
    <p><strong>Language:</strong> ${e.language}</p>
    <p><strong>Selected model:</strong> ${e.model}</p>
    <p><strong>Transcribed with model:</strong> ${transcript?.model || '-'}</p>
    <p><strong>Error:</strong> ${e.error || '-'}</p>
    <p><strong>Transcript manually edited:</strong> ${transcript?.manually_edited === 1 ? 'yes' : 'no'}</p>
  `;

  if (!transcript) {
    segmentsEl.innerHTML = '<li>Transcript not ready yet...</li>';
    return;
  }

  const segments = JSON.parse(transcript.segments_json || '[]');
  segmentsEl.innerHTML = segments
    .map((seg) => `<li><a href="#t-${seg.start}">${stamp(seg.start)}</a> ${seg.text}</li>`)
    .join('') || '<li>No segments.</li>';
};

editForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  editStatusEl.textContent = 'Saving...';

  const res = await fetch(withBase(`/api/entries/${entryId}`), {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      title: titleEl.value.trim() || null,
      language: languageEl.value || 'auto',
      model: modelEl.value || defaultModel,
      tags: tagsEl.value.trim() || null,
      recordedAt: recordedAtEl.value ? new Date(recordedAtEl.value).toISOString() : null,
      location: locationEl.value.trim() || null,
      transcript: transcriptEl.value
    })
  });

  if (!res.ok) {
    editStatusEl.textContent = 'Save failed';
    return;
  }

  isDirty = false;
  editStatusEl.textContent = 'Saved.';
  await loadDetail();
});

rerunBtn.addEventListener('click', async () => {
  editStatusEl.textContent = 'Queueing transcription...';

  const run = async (confirmManualEdit) => {
    return fetch(withBase(`/api/entries/${entryId}/rerun`), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: modelEl.value || defaultModel,
        confirmManualEdit
      })
    });
  };

  let res = await run(false);
  if (res.status === 409) {
    const confirmOverwrite = window.confirm('Transcript was manually edited. Rerun and overwrite it?');
    if (!confirmOverwrite) {
      editStatusEl.textContent = 'Rerun canceled.';
      return;
    }
    res = await run(true);
  }

  if (!res.ok) {
    editStatusEl.textContent = 'Failed to queue rerun';
    return;
  }

  isDirty = false;
  editStatusEl.textContent = 'Rerun queued.';
  await loadDetail();
});

deleteBtn.addEventListener('click', async () => {
  const ok = window.confirm('Delete this entry and all artifacts?');
  if (!ok) return;

  const res = await fetch(withBase(`/api/entries/${entryId}`), { method: 'DELETE' });
  if (!res.ok) {
    editStatusEl.textContent = 'Delete failed';
    return;
  }

  window.location.href = withBase('/entries');
});

const init = async () => {
  await loadModelConfig(defaultModel);
  updateLanguagePillState();
  await loadDetail();
  setInterval(() => {
    if (!isDirty) void loadDetail();
  }, 3000);
};

void init();
