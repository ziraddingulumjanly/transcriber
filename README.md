# Transcriber

Paste a YouTube link, get the transcript as a Markdown file.

There are two ways to run it. Both use the same page.

## A) On your computer (easiest)
1. Double-click `start.bat` (installs the libraries the first time, then opens http://localhost:8000).
2. Leave `config.js` as it is (`window.TRANSCRIPT_API = ""`).

## B) On GitHub Pages
GitHub Pages only hosts static files, and browsers can't read YouTube captions directly (CORS).
So the page talks to a tiny free helper, `worker.js`, running on Cloudflare Workers.

1. Create a free account at https://dash.cloudflare.com
2. Go to **Workers & Pages -> Create -> Create Worker**, give it a name (e.g. `transcriber`), click **Deploy**.
3. Click **Edit code**, delete the sample code, paste the whole contents of `worker.js`, click **Deploy**.
4. Copy the Worker URL (looks like `https://transcriber.your-name.workers.dev`).
5. Open `config.js` and paste it in:
   `window.TRANSCRIPT_API = "https://transcriber.your-name.workers.dev";`
6. Upload everything except `server.py`, `start.bat`, `requirements.txt` and `worker.js` to a GitHub repo
   (uploading them is harmless, just not needed), then **Settings -> Pages -> Deploy from branch -> main / root**.

Optional: in `worker.js`, replace `'*'` with `'https://YOUR-NAME.github.io'` so only your site can use your Worker.

## Good to know
- YouTube sometimes blocks requests coming from cloud servers. If the Worker version starts failing for a video
  that has captions, the local version (A) is the reliable fallback.
- Uses English captions if available (human-made preferred), otherwise the first language the video has.
- "Include timestamps" gives one `[mm:ss]` line per caption; otherwise the text flows in paragraphs.
