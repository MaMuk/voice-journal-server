const basePath = window.__APP_BASE_PATH || '';
const withBase = (p) => `${basePath}${p}`;
const GERMAN_MODEL_ID = 'primeline/whisper-large-v3-turbo-german';
const BASE_MODEL_ID = 'base';

const entryForm = document.getElementById('entry-form');
const createStatusEl = document.getElementById('create-status');
const titleEl = document.getElementById('title');
const languageEl = document.getElementById('language');
const modelEl = document.getElementById('model');
const tagsEl = document.getElementById('tags');
const recordedAtEl = document.getElementById('recordedAt');
const fileEl = document.getElementById('file');
const recordBtn = document.getElementById('record-btn');
const stopBtn = document.getElementById('stop-btn');
const preview = document.getElementById('preview');
const locationText = document.getElementById('location-text');
const locationRetryBtn = document.getElementById('location-retry');
const languagePillsEl = document.getElementById('language-pills');

const filters = document.getElementById('filters');
const entriesEl = document.getElementById('entries');
const qEl = document.getElementById('q');
const statusEl = document.getElementById('status');

let mediaRecorder;
let chunks = [];
let recordedBlob = null;
let locationValue = null;
let locationDenied = false;
let defaultModel = modelEl.dataset.defaultModel || 'base';

const renderModelOption = (model) => {
  const suffix = model.recommendedFor ? ` (recommended for ${model.recommendedFor})` : '';
  return `<option value="${model.id}">${model.label} — ${model.description}${suffix}</option>`;
};

const ensureModelValue = (value) => {
  const exists = Array.from(modelEl.options).some((opt) => opt.value === value);
  if (!exists && value) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = `${value} — custom`;
    modelEl.appendChild(opt);
  }
  modelEl.value = value;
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
    ensureModelValue(GERMAN_MODEL_ID);
  } else {
    ensureModelValue(BASE_MODEL_ID);
  }
  updateLanguagePillState();
};

const loadModelConfig = async (preferredValue) => {
  const res = await fetch(withBase('/api/config/models'));
  if (!res.ok) return;
  const data = await res.json();

  defaultModel = data.defaultModelId || defaultModel;
  modelEl.innerHTML = data.items.map(renderModelOption).join('');

  const selected = preferredValue || modelEl.value || defaultModel;
  ensureModelValue(selected);
};

const requestLocation = async () => {
  if (!navigator.geolocation) {
    locationText.textContent = 'Unavailable';
    locationDenied = true;
    return;
  }
  await new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        locationValue = `${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`;
        locationText.textContent = locationValue;
        locationDenied = false;
        resolve(undefined);
      },
      (error) => {
        const code = error?.code;
        if (code === 1) {
          locationDenied = true;
          locationText.textContent = `Denied (${error.message || 'permission denied'})`;
        } else if (code === 2) {
          locationDenied = false;
          locationText.textContent = `Unavailable (${error.message || 'position unavailable'})`;
        } else if (code === 3) {
          locationDenied = false;
          locationText.textContent = `Timeout (${error.message || 'request timed out'})`;
        } else {
          locationDenied = false;
          locationText.textContent = `Error (${error?.message || 'unknown'})`;
        }
        resolve(undefined);
      }
    );
  });
};

const resetCreateState = () => {
  recordedBlob = null;
  preview.removeAttribute('src');
  preview.load();
  recordBtn.disabled = false;
  stopBtn.disabled = true;
  applyLanguageSelection('auto');
  ensureModelValue(defaultModel);
};

recordBtn.addEventListener('click', async () => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  mediaRecorder = new MediaRecorder(stream);
  chunks = [];
  mediaRecorder.ondataavailable = (e) => chunks.push(e.data);
  mediaRecorder.onstop = () => {
    recordedBlob = new Blob(chunks, { type: 'audio/webm' });
    preview.src = URL.createObjectURL(recordedBlob);
  };
  mediaRecorder.start();
  recordBtn.disabled = true;
  stopBtn.disabled = false;
});

stopBtn.addEventListener('click', () => {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
  }
  recordBtn.disabled = false;
  stopBtn.disabled = true;
});

locationRetryBtn?.addEventListener('click', async () => {
  locationText.textContent = 'Detecting...';
  await requestLocation();
});

languagePillsEl?.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const button = target.closest('button[data-lang]');
  if (!button) return;
  applyLanguageSelection(button.dataset.lang || 'auto');
});

languageEl.addEventListener('change', () => {
  applyLanguageSelection(languageEl.value || 'auto');
});

entryForm.addEventListener('reset', () => {
  setTimeout(() => {
    resetCreateState();
    updateLanguagePillState();
  }, 0);
});

const readFilters = () => {
  const params = new URLSearchParams();
  if (qEl.value.trim()) params.set('q', qEl.value.trim());
  if (statusEl.value.trim()) params.set('status', statusEl.value.trim());
  return params.toString();
};

const renderItem = (item) => {
  const previewText = item.transcript_preview || '(no transcript yet)';
  return `
    <article class="entry" data-entry-id="${item.id}">
      <div><strong>${item.id}</strong> - <a href="${withBase(`/entries/${item.id}`)}">open</a></div>
      <div>created at: ${item.created_at} | recorded at: ${item.recorded_at || '-'} | status: ${item.status}</div>
      <div>lang: ${item.language} | model: ${item.model}</div>
      <div>location: ${item.location || '-'} | tags: ${item.tags || '-'}</div>
      <div class="muted">${previewText}</div>
      <div class="row"><button type="button" data-action="delete" data-id="${item.id}">Delete</button></div>
    </article>
  `;
};

const loadEntries = async () => {
  const query = readFilters();
  const res = await fetch(withBase(`/api/entries${query ? `?${query}` : ''}`));
  const data = await res.json();
  entriesEl.innerHTML = data.items.map(renderItem).join('') || '<p>No entries yet.</p>';
};

entryForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  createStatusEl.textContent = 'Creating entry...';
  if (!locationDenied && !locationValue) {
    await requestLocation();
  }

  const created = await fetch(withBase('/api/entries'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      title: titleEl.value.trim() || undefined,
      language: languageEl.value || 'auto',
      model: modelEl.value || defaultModel,
      tags: tagsEl.value,
      recordedAt: recordedAtEl.value ? new Date(recordedAtEl.value).toISOString() : undefined,
      location: !locationDenied ? (locationValue || undefined) : undefined
    })
  });

  if (!created.ok) {
    createStatusEl.textContent = 'Failed to create entry';
    return;
  }

  const { id, uploadUrl } = await created.json();
  const file = fileEl.files?.[0] || (recordedBlob ? new File([recordedBlob], 'recording.webm', { type: recordedBlob.type }) : null);

  if (!file) {
    createStatusEl.textContent = `Entry ${id} created without audio.`;
    entryForm.reset();
    resetCreateState();
    await loadEntries();
    return;
  }

  const formData = new FormData();
  formData.append('audio', file);

  const uploaded = await fetch(uploadUrl, { method: 'PUT', body: formData });
  if (!uploaded.ok) {
    createStatusEl.textContent = 'Audio upload failed';
    return;
  }

  createStatusEl.textContent = `Entry ${id} uploaded and queued.`;
  entryForm.reset();
  resetCreateState();
  await loadEntries();
});

filters.addEventListener('submit', (event) => {
  event.preventDefault();
  void loadEntries();
});

entriesEl.addEventListener('click', async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.dataset.action !== 'delete') return;

  const id = target.dataset.id;
  if (!id) return;
  const ok = window.confirm(`Delete entry ${id}? This removes audio and transcript artifacts.`);
  if (!ok) return;

  const res = await fetch(withBase(`/api/entries/${id}`), { method: 'DELETE' });
  if (!res.ok) {
    window.alert('Delete failed');
    return;
  }
  await loadEntries();
});

const init = async () => {
  await loadModelConfig(defaultModel);
  resetCreateState();
  await requestLocation();
  updateLanguagePillState();
  await loadEntries();
  setInterval(() => void loadEntries(), 3000);
};

void init();
