"""Offline provider and data boundary tests. No live provider requests."""
import base64
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch, Mock

import numpy as np
import local_study as study
import study_cloud as cloud


def refuse(callback):
    try:
        callback()
    except ValueError:
        return
    raise AssertionError("Expected an explicit refusal")


def test():
    data = b"\x89PNG\r\n\x1a\nfixture"
    digest = hashlib.sha256(data).hexdigest()
    config = dict(endpoint="https://mock.invalid/v1/chat/completions", model="test", estimated_usd=.01)
    recipe = dict(names=[f"Area {i}" for i in range(9)], priority=[7, 4, 0])
    with TemporaryDirectory() as tmp, patch.object(study, "ollama", side_effect=[
            {"response": "A hub"}, {"response": '{"names":["unterminated'}]):
        refuse(lambda: study.plan(data, Path(tmp)))
        assert not (Path(tmp)/"plan.json").exists()
    frame = np.zeros((140, 150, 3), np.uint8)
    frame[:30, :30:2] = 255
    with TemporaryDirectory() as tmp, patch.object(cloud, "build_opener") as opener, \
            patch.object(study, "ollama", side_effect=AssertionError("Unexpected model call")):
        folder = Path(tmp)
        cached = folder/"plan.json"
        cached.write_text(json.dumps(dict(sha256=digest, recipe=recipe)))
        standard = study.choose(data, frame, folder, "standard")
        assert standard["priority"][0] == 0 and "names" not in standard
        assert study.choose(data, frame, folder, "ollama") == recipe
        refuse(lambda: study.choose(b"changed", frame, folder, "ollama"))
        refuse(lambda: study.choose(data, frame, folder, "standard", config))
        labels = study.choose(data, frame, folder, "ollama", labels_only=True)
        assert labels["names"] == recipe["names"]
        assert study.actions(frame, standard) == study.actions(frame, labels)
        for ranks in ([0, 0, 2], [False, 1, 2], [0, 2, 3, 4], [3, 9, 4]):
            refuse(lambda: study.validate(dict(recipe, priority=ranks)))
        secret = Mock(return_value="fake-key")
        for endpoint in ("http://example.invalid", "https://user@host", "https://host/?key=test"):
            refuse(lambda: cloud.cloud_plan(data, "p", dict(config, endpoint=endpoint), ask=lambda _: "", secret=secret))
        refuse(lambda: cloud.cloud_plan(data, "p", config, ask=lambda _: "SEND other", secret=secret))
        secret.assert_not_called()
        opener.assert_not_called()
        respond = opener.return_value.open
        output = respond.return_value.__enter__.return_value
        output.read.return_value = json.dumps(dict(choices=[dict(message=dict(content=json.dumps(recipe)))]))
        def approve(prompt):
            assert config["endpoint"] in prompt and "0.01" in prompt and digest[:12] in prompt
            return "SEND " + digest[:12]
        actual = cloud.cloud_plan
        def simulate(*args):
            return actual(*args, ask=approve, secret=secret)
        with patch.object(cloud, "cloud_plan", side_effect=simulate):
            assert study.choose(data, frame, folder, "cloud", config) == recipe
        respond.assert_called_once()
        refuse(lambda: study.choose(data, frame, folder, "cloud", config, desktop={"consent": False}))
        respond.assert_called_once()
        request = respond.call_args.args[0]
        assert request.full_url == config["endpoint"]
        assert request.get_header("Authorization") == "Bearer fake-key"
        assert b"fake-key" not in request.data
        assert base64.b64encode(data) in request.data
        assert not any(b"fake-key" in f.read_bytes() for f in folder.iterdir())
        refuse(lambda: cloud.NoRedirect().redirect_request(None))
        output.read.return_value = b"{}"
        refuse(lambda: simulate(data, "p", config))
        assert respond.call_count == 2
        output.read.return_value = json.dumps(dict(choices=[dict(message=dict(content=json.dumps(recipe)))]))
        desktop = dict(digest=digest, consent=True, key="fake-key")
        assert study.choose(data, frame, folder, "cloud", config, desktop=desktop) == recipe
        assert respond.call_count == 3
    print("PASS default isolation, cached identity, label-only geometry, invalid plans, consent, simulated cloud, redaction, no redirect or retry")


if __name__ == "__main__":
    test()
