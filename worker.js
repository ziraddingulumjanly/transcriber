// Cloudflare Worker: fetches YouTube captions and returns them as JSON with CORS enabled,
// so a static site (GitHub Pages) can use it.  Deploy steps are in README.md.

const CORS = {
  'Access-Control-Allow-Origin': '*', // optionally replace * with https://YOUR-NAME.github.io
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS },
  });

function extractVideoId(input) {
  const text = (input || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(text)) return text;
  const match = text.match(/(?:v=|\/shorts\/|\/embed\/|\/live\/|\/v\/|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (!match) throw new HttpError(400, "That doesn't look like a YouTube video link.");
  return match[1];
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function decodeEntities(text) {
  return text
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function parseCaptions(body) {
  const trimmed = body.trim();
  if (trimmed.startsWith('{')) { // json3 format
    const data = JSON.parse(trimmed);
    return (data.events || [])
      .filter(e => e.segs)
      .map(e => [(e.tStartMs || 0) / 1000, e.segs.map(s => s.utf8).join('').replace(/\s+/g, ' ').trim()])
      .filter(([, text]) => text);
  }
  const out = []; // XML formats
  for (const m of body.matchAll(/<text start="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g)) {
    out.push([parseFloat(m[1]), decodeEntities(m[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()]);
  }
  if (!out.length) {
    for (const m of body.matchAll(/<p t="(\d+)"[^>]*>([\s\S]*?)<\/p>/g)) {
      out.push([Number(m[1]) / 1000, decodeEntities(m[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()]);
    }
  }
  return out.filter(([, text]) => text);
}

async function getTranscript(videoId) {
  const response = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
    },
    body: JSON.stringify({
      context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 34, hl: 'en', gl: 'US' } },
      videoId,
    }),
  });
  if (!response.ok) throw new HttpError(502, `YouTube answered with status ${response.status}.`);
  const player = await response.json();

  const status = player.playabilityStatus?.status;
  if (status && status !== 'OK') {
    const reason = player.playabilityStatus.reason || 'This video is unavailable.';
    throw new HttpError(502, status === 'LOGIN_REQUIRED' ? `YouTube asked for sign-in: ${reason}` : reason);
  }

  const tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  if (!tracks || !tracks.length) throw new HttpError(404, 'No captions were found for this video.');

  const english = tracks.filter(t => t.languageCode?.startsWith('en'));
  const pool = english.length ? english : tracks;
  const track = pool.find(t => t.kind !== 'asr') || pool[0]; // prefer human-made captions

  const url = new URL(track.baseUrl);
  url.searchParams.set('fmt', 'json3');
  const captionResponse = await fetch(url.toString());
  const raw = await captionResponse.text();
  const segments = raw.trim() ? parseCaptions(raw) : [];
  if (!segments.length) throw new HttpError(502, 'YouTube returned an empty transcript. Try again in a moment.');

  return {
    videoId,
    title: player.videoDetails?.title || `YouTube ${videoId}`,
    channel: player.videoDetails?.author || 'Unknown Channel',
    language: track.name?.simpleText || track.languageCode,
    segments,
  };
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    try {
      const input = new URL(request.url).searchParams.get('url');
      return json(await getTranscript(extractVideoId(input)));
    } catch (error) {
      return json({ error: error.message || 'Something went wrong.' }, error.status || 502);
    }
  },
};
