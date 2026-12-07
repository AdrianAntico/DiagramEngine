"""A mutable native diagram can reuse a prior archive only on exact content."""
from copy import deepcopy
from unittest.mock import patch

import diagramengine as de
import pytest


def graph():
    return de.Diagram(id="job", nodes=[de.Node(1, "Start"), de.Node("1", "Finish")],
                      edges=[de.Edge("flow", 1, "1")],
                      metadata={"quantity": 0, "weight": 0.0, "extra": {"a": 1, "b": 2}})


def check_full_save(doc, path):
    # The established owner path always validates, detaches and serializes.
    expected = path.with_suffix(".reference")
    expected.write_text(de._native_json(de.Open(doc)), encoding="utf8")
    assert de.Save(doc, path) == str(path)
    assert path.read_bytes() == expected.read_bytes()
    return path.read_bytes()


def test_repeat_save_checks_types_order_and_nested_edits(tmp_path):
    doc = graph()
    path = tmp_path / "native.json"
    original = check_full_save(doc, path)
    with patch.object(de, "_validate_and_measure", wraps=de._validate_and_measure) as validate:
        other = tmp_path / "elsewhere.json"
        de.Save(doc, other)
        assert other.read_bytes() == original
        assert validate.call_count == 0

    for edit in [
        lambda: doc["metadata"].update(quantity=False),
        lambda: doc["metadata"].update(quantity=0.0),
        lambda: doc["metadata"].update(weight=-0.0),
        lambda: doc["metadata"].update(extra={"b": 2, "a": 1}),
        lambda: doc["nodes"].reverse(),
        lambda: doc["edges"][0].update(target=1),
        lambda: doc["nodes"][0]["NodeStyleParams"].update(fill="#123456"),
        lambda: doc["nodes"][0].update(label="Edited across an alias"),
    ]:
        edit()
        revised = check_full_save(doc, path)
        assert revised != original
        original = revised
    assert de.Open(path) == de.Open(doc)
    doc["title"] = "Approved"
    with patch.object(de, "_validate_and_measure", wraps=de._validate_and_measure) as validate:
        de.Save(doc, path)
        de.Save(doc, path)
        assert validate.call_count == 1


@pytest.mark.parametrize("edit", [
    lambda doc: doc["edges"][0].update(target="missing"),
    lambda doc: doc["edges"][0].update(source=True),
    lambda doc: doc["metadata"].update(weight=float("nan")),
    lambda doc: doc["metadata"].update(extra=(1, 2)),
    lambda doc: doc["metadata"].update(extra={1: "entry"}),
    lambda doc: doc["nodes"].append(doc["nodes"][0]),
])
def test_invalid_changes_leave_destination_intact(tmp_path, edit):
    doc = graph()
    path = tmp_path / "native.json"
    original = check_full_save(doc, path)
    edit(doc)
    with pytest.raises(ValueError):
        de.Save(doc, path)
    assert path.read_bytes() == original


def test_nested_alias_and_omitted_defaults(tmp_path):
    doc = graph()
    alias = doc["metadata"]["extra"]
    original = check_full_save(doc, tmp_path / "one.json")
    alias["b"] = 7
    assert check_full_save(doc, tmp_path / "two.json") != original

    del doc["nodes"][0]["NodeParams"]["vertices"]
    before = deepcopy(doc)
    check_full_save(doc, tmp_path / "legacy.json")
    assert doc == before

def test_reused_source_path_is_read_again(tmp_path):
    source, destination = tmp_path / "source.json", tmp_path / "copy.json"
    doc = graph()
    before = check_full_save(doc, source)
    de.Save(source, destination)
    assert destination.read_bytes() == before
    doc["title"] = "Changed in source file"
    after = check_full_save(doc, source)
    de.Save(source, destination)
    assert destination.read_bytes() == after != before


def test_validated_save_detects_same_size_dangling_id(tmp_path):
    doc = graph()
    doc["nodes"][0]["id"] = doc["edges"][0]["source"] = "A"
    path = tmp_path / "native.json"
    before = check_full_save(doc, path)
    doc["edges"][0]["source"] = "B"
    with pytest.raises(ValueError, match="Dangling edge"):
        de.Save(doc, path)
    assert path.read_bytes() == before
