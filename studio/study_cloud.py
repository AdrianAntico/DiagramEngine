"""Explicit, one-image opt-in to an HTTPS multimodal chat endpoint."""
import base64
import getpass
import hashlib
import json
import math
import re
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError("Cloud redirects are disabled. Supply the final HTTPS URL.")


def cloud_plan(data, prompt, config, *, ask=input, secret=getpass.getpass):
    url = config["endpoint"]
    parsed = urlsplit(url)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None
            or parsed.query or parsed.fragment or not url.isascii() or "\\" in url
            or any(ord(c) <= 32 or ord(c) == 127 for c in url)):
        raise ValueError("Use a direct HTTPS endpoint without credentials, queries or fragments.")
    model = config["model"]
    if not isinstance(model, str) or not re.fullmatch(r"[A-Za-z0-9_./:-]{1,150}", model):
        raise ValueError("Specify a chat model identifier.")
    estimate = config["estimated_usd"]
    if type(estimate) not in (float, int) or not math.isfinite(estimate) or estimate < 0:
        raise ValueError("Set estimated_usd to your estimate for one request.")
    mime = next((name for sig, name in [(b"\x89PNG", "png"), (b"\xff\xd8", "jpeg"), (b"RIFF", "webp")]
                 if data.startswith(sig)), None)
    if not mime:
        raise ValueError("Use PNG, JPEG or WebP for the cloud provider.")
    digest = hashlib.sha256(data).hexdigest()[:12]
    consent = (f"Send the entire shared image including metadata ({len(data)} bytes, SHA256 {digest}) "
               f"and the planning prompt to {url} using {model}?\n"
               f"Your estimate USD {estimate:g} for one request. Actual charges may differ. "
               f"Type SEND {digest} to authorize this image only: ")
    if ask(consent) != f"SEND {digest}":
        raise ValueError("Cancelled before sending any data.")
    key = secret("Provider key for this request (hidden): ")
    if not key or not key.isascii() or not key.isprintable() or key.strip() != key:
        raise ValueError("Enter a nonempty API key without surrounding whitespace.")
    payload = dict(model=model, messages=[dict(role="user", content=[
        dict(type="text", text=prompt),
        dict(type="image_url", image_url=dict(url="data:image/"+mime+";base64,"+
                                               base64.b64encode(data).decode()))])])
    request = Request(url, data=json.dumps(payload).encode(),
                      headers={"Authorization": "Bearer "+key, "Content-Type": "application/json"})
    try:
        with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=90) as response:
            result = json.loads(response.read(128000))
        content = result["choices"][0]["message"]["content"]
        if not isinstance(content, str) or key in content:
            raise ValueError()
        return json.loads(content)
    except (OSError, KeyError, IndexError, TypeError, ValueError):
        raise ValueError("Cloud planning failed. Check endpoint, model and key. No retry was sent.") from None
