const form = document.getElementById('entry-form');
const languageEl = document.getElementById('language');
const tagsEl = document.getElementById('tags');
const recordedAtEl = document.getElementById('recordedAt');
const fileEl = document.getElementById('file');
const recordBtn = document.getElementById('record-btn');
const stopBtn = document.getElementById('stop-btn');
const preview = document.getElementById('preview');
const statusEl = document.getElementById('status');
const locBtn = document.getElementById('loc-btn');
const locationText = document.getElementById('location-text');

let mediaRecorder;
let chunks = [];
let recordedBlob = null;
let locationValue = null;

locBtn.addEventListener('click', () => {
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      locationValue = `${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`;
      locationText.textContent = locationValue;
    },
    () => {
      locationText.textContent = 'Location permission denied';
    }
  );
});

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

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  statusEl.textContent = 'Creating entry...';

  const created = await fetch('/api/entries', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      language: languageEl.value,
      tags: tagsEl.value,
      recordedAt: recordedAtEl.value ? new Date(recordedAtEl.value).toISOString() : undefined,
      location: locationValue || undefined
    })
  });

  if (!created.ok) {
    statusEl.textContent = 'Failed to create entry';
    return;
  }

  const { id, uploadUrl } = await created.json();

  const file = fileEl.files?.[0] || (recordedBlob ? new File([recordedBlob], 'recording.webm', { type: recordedBlob.type }) : null);
  if (!file) {
    statusEl.textContent = 'Pick or record an audio file';
    return;
  }

  const formData = new FormData();
  formData.append('audio', file);

  const uploaded = await fetch(uploadUrl, { method: 'PUT', body: formData });
  if (!uploaded.ok) {
    statusEl.textContent = 'Audio upload failed';
    return;
  }

  statusEl.textContent = `Uploaded. Redirecting to entry ${id}...`;
  window.location.href = `/entries/${id}`;
});
