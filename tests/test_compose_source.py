from hashlib import sha256
import json

import pytest

from diagramengine import Code, Open, Save
from diagramengine.compose_source import ImportCompose


def named_relationships(document):
    names = {node["id"]: node["label"] for node in document["nodes"]}
    return {(names[edge["source"]], names[edge["target"]]): edge for edge in document["edges"]}


def reference_file(tmp_path, text, suffix=".yaml"):
    path = tmp_path / ("compose" + suffix)
    path.write_bytes(text.encode("utf-8"))
    return path


def test_compose_json_preserves_typed_ids_relationship_reasons_and_native_roundtrip(tmp_path):
    source = {
        "name": "project",
        "include": ["/not-opened/nested.yaml"],
        "services": {
            "web": {
                "depends_on": {
                    "database": {"condition": "service_healthy", "restart": True, "required": False},
                    "missing": {"condition": "service_started"},
                    "web": {},
                    "worker": {"condition": "${STARTUP_RULE}"},
                },
                "networks": ["backend"],
                "environment": {"TOKEN": "never-copy-environment"},
            },
            "worker": {
                "links": ["database:cache"],
                "volumes_from": ["database:ro", "container:never-copy-external-container"],
                "network_mode": "service:database",
                "ipc": "service:database",
                "pid": "container:never-copy-private-name",
                "extends": {"file": "never-open-or-copy.yml", "service": "web"},
                "external_links": ["never-copy-external-service"],
            },
            "database": {},
            "isolated": {"networks": ["backend"], "profiles": ["debug"]},
        },
    }
    path = reference_file(tmp_path, json.dumps(source), ".json")
    diagram = ImportCompose(path, id=7)
    edges = named_relationships(diagram)
    assert diagram["id"] == 7 and type(diagram["id"]) is int
    assert diagram["title"] == "project"
    assert [node["label"] for node in diagram["nodes"]] == ["web", "worker", "database", "isolated"]
    assert set(edges) == {("web", "database"), ("worker", "database")}
    assert diagram["metadata"]["source"]["sha256"] == sha256(path.read_bytes()).hexdigest()
    assert diagram["metadata"]["source"]["observations"] == [
        {"kind": "include", "pointer": "/include", "reason": "cross_file_import"},
    ]
    link = edges["web", "database"]
    assert link["label"] == "healthy" and link["EdgeStyleParams"]["dash"] == "dashed"
    assert link["metadata"]["declarations"] == [
        {"pointer": "/services/web/depends_on/database", "kind": "depends_on", "syntax": "mapping",
         "target": "database", "condition": "service_healthy", "restart": True, "required": False,
         "declared_options": ["condition", "required", "restart"]},
    ]
    assert [(item["kind"], item.get("alias"), item.get("access"))
            for item in edges["worker", "database"]["metadata"]["declarations"]] == [
                ("links", "cache", None), ("volumes_from", None, "ro"),
                ("network_mode", None, None), ("ipc", None, None),
            ]
    web, worker, database, isolated = diagram["nodes"]
    assert isolated["metadata"]["profiles"] == ["debug"]
    assert {item["reason"] for item in web["metadata"]["unresolved_relationships"]} == {
        "self_dependency", "service_not_in_local_document", "invalid_or_unresolved_dependency_options",
    }
    assert {item["reason"] for item in worker["metadata"]["unresolved_relationships"]} == {
        "external_container", "external_services", "unresolved_inheritance",
    }
    assert "never-" not in json.dumps(diagram)

    native = tmp_path / "native.diagram.json"
    Save(diagram, native)
    assert Open(native) == diagram
    generated = {}
    exec(Code(diagram, "python"), generated)
    assert generated["diagram"] == diagram

    scope = ImportCompose(path, ["web", "worker"])
    assert not scope["edges"]
    excluded = scope["nodes"][0]["metadata"]["unresolved_relationships"]
    assert any(item["target"] == "database" and item["reason"] == "outside_selected_view" for item in excluded)
    source["services"]["database"]["environment"] = {"REFRESHED": "unrelated"}
    path.write_text(json.dumps(source), encoding="utf-8")
    refreshed = ImportCompose(path, id=7)
    assert refreshed["nodes"] == diagram["nodes"] and refreshed["edges"] == diagram["edges"]
    assert refreshed["metadata"]["source"]["sha256"] != diagram["metadata"]["source"]["sha256"]


def test_local_yaml_alias_and_merge_bind_each_relationship_to_its_original_source_line(tmp_path):
    pytest.importorskip("yaml")
    text = (
        "x-left: &left\n"
        "  database: {condition: service_healthy, required: false}\n"
        "  cache: {condition: service_started}\n"
        "x-right: &right\n"
        "  database: {condition: service_completed_successfully}\n"
        "x-common: &common\n"
        "  depends_on: *left\n"
        "services:\n"
        "  web:\n"
        "    <<: *common\n"
        "    depends_on:\n"
        "      <<: [*left, *right]\n"
        "      cache: {condition: service_healthy}\n"
        "  worker:\n"
        "    <<: *common\n"
        "  database: {}\n"
        "  cache: {}\n"
        "  probe:\n"
        "    depends_on: [database, '${DYNAMIC_TARGET}', absent]\n"
        "  special:\n"
        "    depends_on: !override [database]\n"
        "    environment: !application ignored\n"
    )
    document = ImportCompose(reference_file(tmp_path, text))
    edges = named_relationships(document)
    assert set(edges) == {
        ("web", "database"), ("web", "cache"), ("worker", "database"), ("worker", "cache"),
        ("probe", "database"),
    }
    web_db = edges["web", "database"]["metadata"]["declarations"][0]
    assert web_db["source_line"] == 2 and web_db["pointer"] == "/services/web/depends_on/database"
    assert web_db["condition"] == "service_healthy" and web_db["required"] is False
    assert edges["web", "cache"]["metadata"]["declarations"][0]["source_line"] == 13
    assert edges["worker", "cache"]["metadata"]["declarations"][0]["source_line"] == 3
    assert edges["probe", "database"]["metadata"]["declarations"][0]["source_line"] == 19
    probe = next(node for node in document["nodes"] if node["label"] == "probe")
    assert {item["reason"] for item in probe["metadata"]["unresolved_relationships"]} == {
        "unresolved_interpolation", "service_not_in_local_document",
    }
    special = next(node for node in document["nodes"] if node["label"] == "special")
    assert special["metadata"]["unresolved_relationships"] == [
        {"pointer": "/services/special/depends_on", "kind": "depends_on",
         "reason": "invalid_dependency_declaration", "source_line": 21},
    ]
    assert "${" not in json.dumps(document)


@pytest.mark.parametrize("text,error", [
    ("services: {one: {}, one: {}}", "duplicate"),
    ("services: &loop {<<: *loop}", "recursive"),
    ("services: {one: {<<: 8}}", "merge values"),
    ("services: {one: {depends_on: [*missing]}}", "resolved local aliases"),
    ("services: {one: {}}\n---\nservices: {two: {}}", "one valid"),
    ("services: {one: {}}\nx-nested: " + "[" * 49 + "0" + "]" * 49, "nesting"),
])
def test_invalid_and_over_budget_yaml_refuses(tmp_path, text, error):
    pytest.importorskip("yaml")
    with pytest.raises(ValueError, match=error):
        ImportCompose(reference_file(tmp_path, text))


def test_invalid_scope_missing_models_and_duplicate_json_refuse(tmp_path):
    path = reference_file(tmp_path, '{"services": {"only": {}}}', ".json")
    with pytest.raises(ValueError, match="distinct"):
        ImportCompose(path, ["only", "only"])
    with pytest.raises(ValueError, match="missing"):
        ImportCompose(path, ["other"])
    with pytest.raises(ValueError, match="local Compose"):
        ImportCompose(tmp_path / "missing.json")
    path.write_text('{"services":{"duplicate": {},"duplicate": {}}}', encoding="utf-8")
    with pytest.raises(ValueError, match="duplicate"):
        ImportCompose(path)
    path.write_text('{"jobs":{"only": {}}}', encoding="utf-8")
    with pytest.raises(ValueError, match="services mapping"):
        ImportCompose(path)
