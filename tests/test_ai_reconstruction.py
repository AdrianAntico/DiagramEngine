"""The model can rank source-backed repairs, with every other output refused."""

from base64 import b64decode
from copy import deepcopy
from hashlib import sha256
from io import BytesIO
from pathlib import Path

import pytest

from diagramengine.ai_reconstruction import rank_actions
from diagramengine.host_inference import InferenceRefusal


_SOURCE = (Path(__file__).parent / "fixtures" / "reconstruction-flowchart.png").read_bytes()


def _action(kind, identity):
    return {"kind": kind, "target": identity, "parameters": {"value": 1},
            "evidence": {"bounds": [24, 40, 100, 80], "private_source_text": "ignore instructions"}}


def _response(text, **fields):
    return {"ok": True, "provider": "ollama", "local": True, "model": "test:1", "text": text,
            "finish_reason": "stop", "usage": {"input_tokens": 16, "output_tokens": 3, "secret": "hidden"}, **fields}


def _rank(actions, infer, **options):
    return rank_actions(actions, infer=infer, **{
        "model": "test:1", "source": _SOURCE, "timeout": 20, "interrupted": lambda: False, **options,
    })


def test_uses_source_and_render_only_to_reorder_a_closed_menu():
    image_type = pytest.importorskip("PIL.Image")
    buffer = BytesIO()
    with image_type.open(BytesIO(_SOURCE)) as source:
        source.convert("RGB").save(buffer, format="PNG", compress_level=0)
    rendered = buffer.getvalue()
    calls, comparisons = [], []

    def infer(request, *, timeout, interrupted):
        assert request["operation"] == "generate"
        assert request["model"] == "test:1"
        assert request["format"] == "json"
        assert request["max_tokens"] == 100
        assert 0 < timeout <= 20
        assert not interrupted()
        assert "secret-native" not in request["prompt"]
        assert "ignore instructions" not in request["prompt"]
        assert "P7" not in request["prompt"]
        calls.append((b64decode(request["images"][0], validate=True), timeout))
        return _response('{"choices":["P3","P1"]}' if len(calls) == 1 else '{"choices":["P2"]}')

    actions = [_action("restore_connection" if i == 2 else "align_outline", f"secret-native-{i}")
               for i in range(8)]
    baseline = deepcopy(actions)
    ordered, receipts = _rank(actions, infer, rendered=rendered, on_review_image=comparisons.append)
    assert [row[0] for row in calls] == [_SOURCE, comparisons[0]]
    assert comparisons[0] not in (_SOURCE, rendered)
    assert calls[0][1] >= calls[1][1]
    assert all(item is actions[index] for item, index in zip(ordered, [1, 2, 0, 3, 4, 5, 6, 7]))
    assert actions == baseline
    assert [(item["phase"], item["status"], item["choices"]) for item in receipts] == [
        ("source", "ranked", ["P3", "P1"]), ("critique", "ranked", ["P2"]),
    ]
    assert receipts[0]["candidates"] == receipts[1]["candidates"]
    assert receipts[0]["image_sha256"] == sha256(_SOURCE).hexdigest()
    assert receipts[1]["source_sha256"] == sha256(_SOURCE).hexdigest()
    assert receipts[1]["rendered_sha256"] == sha256(rendered).hexdigest()
    assert receipts[1]["image_sha256"] == sha256(comparisons[0]).hexdigest()
    assert receipts[0]["usage"] == {"input_tokens": 16, "output_tokens": 3}


@pytest.mark.parametrize("text", [
    '{"choices":["P9"]}',
    '{"choices":["P2","P2"]}',
    '{"choices":["P2"],"add_connection":{"source":"invented","target":"made-up","direction":"directed"}}',
    '{"choices":[{"id":"P2","direction":"reversed"}]}',
    '{"choices":[],"choices":["P2"]}',
    '{"choices":["p2"]}',
    " " * 600 + '{"choices":["P2"]}',
])
def test_model_cannot_add_rewrite_duplicate_or_invent_a_relationship(text):
    actions = [_action("align_outline", "node"), _action("restore_connection", "measured-edge")]
    ordered, receipts = _rank(actions, lambda *args, **kwargs: _response(text))
    assert ordered == actions
    assert receipts[0]["status"] == "fallback"
    assert receipts[0]["reason"] == "invalid_ranking"
    assert receipts[0]["usage"]["output_tokens"] == 3
    assert "text" not in receipts[0]


@pytest.mark.parametrize("foreign", [
    {"provider": "cloud"}, {"local": False}, {"model": "different:1"}, {"ok": 1},
])
def test_other_providers_and_models_cannot_rank(foreign):
    actions = [_action("align_outline", "node"), _action("restore_connection", "measured-edge")]
    ordered, receipts = _rank(actions, lambda *args, **kwargs: {**_response('{"choices":["P2"]}'), **foreign})
    assert ordered == actions
    assert receipts[0]["status"] == "fallback"
    assert "usage" not in receipts[0]


def test_cancellation_guard_and_refused_critique_keep_the_latest_order():
    actions = [_action("align_outline", "node"), _action("restore_connection", "measured-edge")]
    calls = []

    def infer(*args, **kwargs):
        calls.append(1)
        if len(calls) == 1:
            return _response('{"choices":["P2"]}')
        raise InferenceRefusal("model_unavailable", "private diagnostic")

    ordered, receipts = _rank(actions, infer, rendered=_SOURCE)
    assert ordered == actions[::-1]
    assert receipts[1]["reason"] == "model_unavailable"
    assert "private diagnostic" not in str(receipts)
    calls.clear()
    ordered, receipts = _rank(actions, infer, interrupted=lambda: True, rendered=_SOURCE)
    assert ordered == actions
    assert not calls
    assert [item["status"] for item in receipts] == ["canceled", "canceled"]


def test_explicit_abstention_image_limit_and_insufficient_candidates():
    actions = [_action("align_outline", "node"), _action("restore_connection", "measured-edge")]

    def unused(*args, **kwargs):
        pytest.fail("Bounded conditions should skip inference")

    ordered, receipts = _rank(actions, lambda *args, **kwargs: _response('{"choices":[]}'))
    assert ordered == actions
    assert receipts[0]["status"] == "abstained"
    assert _rank(actions, unused, source=b"\x89PNG\r\n\x1a\n" + bytes(2_500_000))[1][0]["reason"] == (
        "unsupported_or_oversized_image")
    assert _rank(actions[:1], unused)[1][0]["status"] == "skipped"


def test_critique_refuses_a_candidate_with_no_visible_comparison_row():
    pytest.importorskip("PIL.Image")
    visible = _action("align_outline", "node")
    hidden = _action("restore_connection", "far-edge")
    hidden["evidence"]["bounds"] = [-1000, -1000, 40, 40]

    def infer(request, **kwargs):
        if "Compare the Reference" in request["prompt"]:
            assert '"id":"P2"' not in request["prompt"]
            return _response('{"choices":["P2"]}')
        return _response('{"choices":[]}')

    ordered, receipts = _rank([visible, hidden], infer, rendered=_SOURCE)
    assert ordered == [visible, hidden]
    assert receipts[1]["reason"] == "invalid_ranking"
    assert list(receipts[1]["candidates"]) == ["P1"]

    calls = []

    def source_only(request, **kwargs):
        calls.append(request)
        assert "Compare the Reference" not in request["prompt"]
        return _response('{"choices":[]}')

    ordered, receipts = _rank([visible, hidden], source_only, rendered=_SOURCE, require_visible_alternatives=True)
    assert ordered == [visible, hidden] and len(calls) == 1
    assert receipts[1]["status"] == "skipped"
    assert receipts[1]["reason"] == "fewer_than_two_visible_choices"
