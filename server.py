"""Transcriber: serves the web page and the /api/transcript endpoint.

Run:  py server.py   then open http://localhost:8000
"""
import json
import re
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import yt_dlp
from youtube_transcript_api import YouTubeTranscriptApi

ROOT = Path(__file__).parent
PORT = 8000

ID_PATTERNS = [
    r"(?:v=|/shorts/|/embed/|/live/|/v/)([A-Za-z0-9_-]{11})",
    r"youtu\.be/([A-Za-z0-9_-]{11})",
]


def extract_video_id(url):
    url = url.strip()
    if re.fullmatch(r"[A-Za-z0-9_-]{11}", url):
        return url
    for pattern in ID_PATTERNS:
        match = re.search(pattern, url)
        if match:
            return match.group(1)
    raise ValueError("That doesn't look like a YouTube video link.")


def get_metadata(video_id):
    options = {"quiet": True, "no_warnings": True, "skip_download": True, "noplaylist": True}
    try:
        with yt_dlp.YoutubeDL(options) as ydl:
            info = ydl.extract_info(f"https://www.youtube.com/watch?v={video_id}", download=False)
        return (
            info.get("title") or "Untitled Video",
            info.get("channel") or info.get("uploader") or "Unknown Channel",
        )
    except Exception:
        return f"YouTube {video_id}", "Unknown Channel"


def fetch_segments(video_id):
    api = YouTubeTranscriptApi()
    transcripts = api.list(video_id)
    try:
        chosen = transcripts.find_transcript(["en"])
    except Exception:
        chosen = next(iter(transcripts))  # any available language
    fetched = chosen.fetch()
    return [[s.start, s.text.replace("\n", " ").strip()] for s in fetched if s.text.strip()], chosen.language


def make_transcript(url):
    video_id = extract_video_id(url)
    title, channel = get_metadata(video_id)
    segments, language = fetch_segments(video_id)
    if not segments:
        raise ValueError("This video has no transcript text.")
    return {"videoId": video_id, "title": title, "channel": channel, "language": language, "segments": segments}


def friendly_error(error):
    name = type(error).__name__
    messages = {
        "TranscriptsDisabled": "Captions are turned off for this video.",
        "NoTranscriptFound": "No captions were found for this video.",
        "VideoUnavailable": "This video is unavailable (private, removed, or region-locked).",
        "VideoUnplayable": "This video can't be played, so no transcript is available.",
        "AgeRestricted": "This video is age-restricted, so its transcript can't be fetched.",
        "RequestBlocked": "YouTube blocked the request from this network. Try again later or from another connection.",
        "IpBlocked": "YouTube blocked the request from this network. Try again later or from another connection.",
        "StopIteration": "No captions were found for this video.",
    }
    return messages.get(name) or str(error) or name


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/transcript":
            params = parse_qs(parsed.query)
            url = (params.get("url") or [""])[0]
            try:
                self.send_json(200, make_transcript(url))
            except ValueError as error:
                self.send_json(400, {"error": str(error)})
            except Exception as error:
                self.send_json(502, {"error": friendly_error(error)})
            return
        if parsed.path in ("/server.py", "/requirements.txt", "/worker.js", "/start.bat"):
            self.send_error(404)
            return
        super().do_GET()

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    address = f"http://localhost:{PORT}"
    print(f"Transcriber running at {address}  (Ctrl+C to stop)")
    threading.Timer(0.8, lambda: webbrowser.open(address)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
        sys.exit(0)
