"""Loopback-only server for measured navigation stages."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
from threading import Lock
from time import perf_counter

lock=Lock()

class MeasuredHandler(SimpleHTTPRequestHandler):
    def setup(self):
        self.accepted=perf_counter()
        super().setup()

    def parse_request(self):
        self.request=perf_counter()
        return super().parse_request()

    def guess_type(self,path):
        started=perf_counter()
        value=super().guess_type(path)
        self.mime_ms=(perf_counter()-started)*1000
        return value

    def end_headers(self):
        self.headers=perf_counter()
        duration=(self.headers-self.request)*1000
        self.send_header('Server-Timing',f'prepare;dur={duration:.3f}')
        super().end_headers()

    def finish(self):
        super().finish()
        if not getattr(self,'path','').endswith('.html') or not hasattr(self,'headers'):
            return
        data=dict(path=self.path,request_ms=(self.request-self.accepted)*1000,
                  prepare_ms=(self.headers-self.request)*1000,
                  mime_ms=getattr(self,'mime_ms',None),
                  finish_ms=(perf_counter()-self.headers)*1000)
        with lock, Path('server-timing.jsonl').open('a',encoding='utf8') as file:
            file.write(json.dumps(data)+'\n')

    def log_message(self,*args):
        pass

if __name__=='__main__':
    server=ThreadingHTTPServer(('127.0.0.1',0),MeasuredHandler)
    Path('SERVER-PROFESSIONAL.json').write_text(json.dumps({'port':server.server_port,'pid':os.getpid()}))
    server.serve_forever()
