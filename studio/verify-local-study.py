"""Run with python studio/verify-local-study.py. No model downloads or live edits."""
from unittest.mock import patch
import json
import tempfile
from pathlib import Path
import local_study as study
import numpy as np


def verify():
    frame = np.zeros((160, 240, 3), dtype=np.uint8)
    frame[40:120, 40:200] = [150, 230, 190]
    frame[65:95, 85:155] = 0
    recipe = dict(priority=[0, 2, 4])
    nodes = study.actions(frame, recipe)
    assert nodes == study.actions(frame, recipe)
    assert not study.actions(frame, recipe, frame, len(nodes))
    assert len({n["id"] for n in nodes}) == len(nodes)
    assert all(n["shape"] in {"rectangle", "path"} for n in nodes)
    assert any(n.get("path", "").count("M ") > 1 for n in nodes)
    for n in nodes:
        assert len(n.get("path", "")) <= 24000
        assert all(0 <= float(v) <= 1 for v in n.get("path", "").split() if v not in {"M", "L", "Z"})
    with tempfile.TemporaryDirectory() as d, patch.object(study, "send", return_value={"nodes": nodes}) as send:
        try:
            study.study(None, Path(d))
        except ValueError as err:
            assert "blank" in str(err)
        else:
            raise AssertionError("Accepted a nonempty Studio canvas")
        send.assert_called_once_with(None, "inspect")
    with patch.object(study, "build_opener") as opener:
        client = opener.return_value
        client.open.return_value.__enter__.return_value.read.return_value = json.dumps(
            {"models": [{"name": "vision", "remote_host": "remote"}]})
        try:
            study.ollama("vision", "test")
        except ValueError as err:
            assert "Remote models" in str(err)
        else:
            raise AssertionError("Remote inference accepted")
        assert client.open.call_count == 1
    print("PASS deterministic contours, holes, exact residual, nonempty refusal and local-only inference")


if __name__ == "__main__":
    verify()
