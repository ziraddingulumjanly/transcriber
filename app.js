const form = document.getElementById('form');
const urlInput = document.getElementById('url');
const goButton = document.getElementById('go');
const timestamps = document.getElementById('timestamps');
const box = document.getElementById('process');
const symbol = document.getElementById('process-symbol');
const heading = document.getElementById('process-heading');
const detail = document.getElementById('process-detail');
const track = document.getElementById('progress-track');
const fill = document.getElementById('progress-fill');
let busy = false;

const ICON_OK = '<svg class="success-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m7.5 12 3 3 6-6"/></svg>';
const ICON_ERR = '<svg class="error-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 7v6M12 17h.01"/></svg>';

function showProgress(message, pct = 5) {
  box.hidden = false;
  symbol.innerHTML = '<span class="spinner"></span>';
  heading.textContent = 'Fetching transcript...';
  detail.textContent = message;
  track.hidden = false;
  fill.style.width = pct + '%';
  track.setAttribute('aria-valuenow', String(pct));
}

function showComplete(filename, note) {
  symbol.innerHTML = ICON_OK;
  heading.textContent = 'Transcript ready!';
  detail.textContent = `${filename} is ready. Your download should start automatically.` + (note ? ' ' + note : '');
  track.hidden = true;
}

function showError(message) {
  box.hidden = false;
  symbol.innerHTML = ICON_ERR;
  heading.textContent = 'Could not get the transcript';
  detail.textContent = message;
  track.hidden = true;
}

function downloadText(text, filename) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}


function clean(name) {
  const cleaned = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().replace(/\.+$/, '');
  return cleaned.slice(0, 150) || 'YouTube Transcript';
}

function stamp(seconds) {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = String(m).padStart(2, '0'), ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function buildMarkdown(data, withTimestamps) {
  let body;
  if (withTimestamps) {
    body = data.segments.map(([start, text]) => `[${stamp(start)}] ${text}`).join('\n');
  } else {
    const paragraphs = [];
    let current = '';
    for (const [, text] of data.segments) {
      current = `${current} ${text}`.trim();
      if (current.length > 600 && /[.!?]$/.test(current)) { paragraphs.push(current); current = ''; }
    }
    if (current) paragraphs.push(current);
    body = paragraphs.join('\n\n');
  }
  const url = `https://www.youtube.com/watch?v=${data.videoId}`;
  return `# ${data.title}\n\n**Channel:** ${data.channel}\n\n**Video URL:** ${url}\n\n---\n\n${body}\n`;
}

function endpoint(url) {
  const base = (window.TRANSCRIPT_API || '').trim();
  const query = new URLSearchParams({ url });
  if (base) return `${base}${base.includes('?') ? '&' : '?'}${query}`;
  if (location.hostname.endsWith('github.io')) {
    throw new Error('No transcript backend is set up yet. Add your Cloudflare Worker URL to config.js (see README).');
  }
  return `api/transcript?${query}`;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  const url = urlInput.value.trim();
  if (!url) return;

  busy = true;
  goButton.disabled = true;
  showProgress('Looking up the video...', 15);
  const creep = setTimeout(() => showProgress('Downloading captions...', 55), 1500);

  try {
    const response = await fetch(endpoint(url));
    let data;
    try { data = await response.json(); } catch { throw new Error('Unexpected reply from the server.'); }
    if (!response.ok || data.error) throw new Error(data.error || 'Request failed.');
    showProgress('Building Markdown...', 90);
    const filename = clean(data.title) + '.md';
    showComplete(filename, data.language ? `(Language: ${data.language})` : '');
    downloadText(buildMarkdown(data, timestamps.checked), filename);
  } catch (error) {
    console.error(error);
    const offline = error instanceof TypeError;
    showError(offline
      ? 'Cannot reach the transcript backend. Locally: make sure server.py is running and open http://localhost:8000. On GitHub Pages: check the Worker URL in config.js.'
      : error.message);
  } finally {
    clearTimeout(creep);
    busy = false;
    goButton.disabled = false;
  }
});
