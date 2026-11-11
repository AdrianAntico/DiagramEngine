from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
import json
import os
import time

gate = Lock()
def clock():
    return time.time_ns() / 1_000_000

class TimedHandler(SimpleHTTPRequestHandler):
    def setup(self):
        self.accepted = clock()
        super().setup()
    def parse_request(self):
        self.parsed = clock()
        return super().parse_request()
    def end_headers(self):
        self.headers_sent = clock()
        super().end_headers()
    def log_message(self, *args):
        pass
    def finish(self):
        try:
            super().finish()
        finally:
            path = getattr(self, "path", "")
            if path.endswith("/dense.html") and hasattr(self, "headers_sent"):
                row = {"path": path, "accepted": self.accepted, "parsed": self.parsed,
                       "headers": self.headers_sent, "finished": clock()}
                with gate, Path("http-timing.jsonl").open("a", encoding="utf8") as stream:
                    stream.write(json.dumps(row) + "\n")

server = ThreadingHTTPServer(("127.0.0.1", 0), TimedHandler)
Path("SERVER-TIMED.json").write_text(json.dumps({"pid": os.getpid(), "port": server.server_port}))
server.serve_forever()
