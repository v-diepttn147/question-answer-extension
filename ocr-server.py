#!/usr/bin/env python3
import base64
import json
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


HOST = "127.0.0.1"
PORT = 8765


class OcrHandler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_cors_response(204)

    def do_POST(self):
        if self.path != "/ocr":
            self.send_json({"error": "Not found"}, 404)
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length) or b"{}")
            image_data = parse_data_url(payload.get("image", ""))
            lang = str(payload.get("lang") or "eng+vie")
            psm = str(payload.get("psm") or "6")
            text = run_tesseract(image_data, lang, psm)

            self.send_json({"text": text})
        except Exception as error:
            self.send_json({"error": str(error)}, 500)

    def send_json(self, payload, status=200):
        body = json.dumps(payload).encode("utf-8")

        self.send_cors_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_cors_response(self, status):
        self.send_response(status)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")

    def log_message(self, fmt, *args):
        print("[%s] %s" % (self.log_date_time_string(), fmt % args))


def parse_data_url(value):
    if not value.startswith("data:image/"):
        raise ValueError("Expected a data:image URL.")

    try:
        _header, encoded = value.split(",", 1)
    except ValueError as error:
        raise ValueError("Invalid image data URL.") from error

    return base64.b64decode(encoded)


def run_tesseract(image_data, lang, psm):
    with tempfile.NamedTemporaryFile(suffix=".png") as image_file:
        image_file.write(image_data)
        image_file.flush()

        result = subprocess.run(
            [
                "tesseract",
                image_file.name,
                "stdout",
                "-l",
                lang,
                "--psm",
                psm,
            ],
            check=False,
            capture_output=True,
            text=True,
        )

    if result.returncode != 0:
        message = (result.stderr or result.stdout or "Tesseract failed.").strip()
        raise RuntimeError(message)

    return " ".join(result.stdout.split())


def main():
    server = ThreadingHTTPServer((HOST, PORT), OcrHandler)
    print(f"OCR server running at http://{HOST}:{PORT}/ocr")
    print("Press Ctrl+C to stop.")
    server.serve_forever()


if __name__ == "__main__":
    main()
