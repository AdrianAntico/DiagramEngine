from hashlib import sha256
import json

import pytest
from diagramengine import Discover, ImportOpenAPI, Open, Save


def test_contract_refs_preserve_exact_pointer_evidence(tmp_path):
    fixture = {
        "openapi": "3.1.0",
        "info": {"title": "Fleet service"},
        "paths": {"/fleet/{id}": {"post": {
            "operationId": "fleet/update",
            "requestBody": {"$ref": "#/components/requestBodies/FleetUpdate"},
            "responses": {
                "200": {"$ref": "#/components/responses/FleetUpdated"},
                "409": {"$ref": "https://external.invalid/errors.json#/Conflict"},
            },
        }}},
        "components": {
            "requestBodies": {"FleetUpdate": {"content": {"application/json": {
                "schema": {"$ref": "#/components/schemas/Vehicle"}, "example": {
                    "$ref": "#/components/schemas/Unused"}
            }}}},
            "responses": {"FleetUpdated": {"content": {"application/json": {
                "schema": {"items": {"$ref": "#/components/schemas/Vehicle"}}
            }}}},
            "schemas": {"Vehicle": {"properties": {
                "tag/condition": {"$ref": "#/components/schemas/T%61g"},
                "revision": {"$ref": "#/components/schemas/Absent"},
                "local": {"$id": "elsewhere.json", "$ref": "#/components/schemas/Unused"},
                "evidence": {"default": {"$ref": "#/components/schemas/Unused"}},
            }}, "Tag": {"allOf": [{"$dynamicRef": "#someAnchor"}, {"$ref": "#/components/schemas/Vehicle"}]},
                "Unused": {}},
        },
    }
    source = tmp_path / "fleet.json"
    data = json.dumps(fixture).encode("utf-8")
    source.write_bytes(data)
    document = ImportOpenAPI(source, ["fleet/update"], id=7)
    assert document["id"] == 7 and document["title"] == "Fleet service"
    assert document["metadata"]["source"]["sha256"] == sha256(data).hexdigest()
    assert "operations" in Discover("ImportOpenAPI")["ImportOpenAPI"]
    nodes = {n["id"]: n for n in document["nodes"]}
    by_pointer = {n["metadata"]["source_pointer"]: n for n in nodes.values()}
    assert len(nodes) == 5 and len(document["edges"]) == 6
    operation = by_pointer["/paths/~1fleet~1{id}/post"]
    assert operation["metadata"]["path"] == "/fleet/{id}"
    assert operation["metadata"]["unresolved_references"][0]["reason"] == "external_or_non_pointer_reference"
    vehicle = by_pointer["/components/schemas/Vehicle"]
    assert {ref["reason"] for ref in vehicle["metadata"]["unresolved_references"]} == {
        "component_missing", "schema_resource_scope",
    }
    target = by_pointer["/components/schemas/Tag"]
    assert target["metadata"]["unresolved_references"][0]["reason"] == "dynamic_or_recursive_reference"
    link = next(e for e in document["edges"] if e["source"] == vehicle["id"])
    assert link["target"] == target["id"]
    assert link["metadata"]["references"] == [{
        "pointer": "/components/schemas/Vehicle/properties/tag~1condition/$ref",
        "reference": "#/components/schemas/T%61g", "kind": "schema",
    }]
    saved = tmp_path / "native.json"
    Save(document, saved)
    assert Open(saved) == document
    fixture["info"]["description"] = "Updated independently"
    source.write_text(json.dumps(fixture), encoding="utf-8")
    refreshed = ImportOpenAPI(source, ["fleet/update"], id=7)
    assert refreshed["nodes"] == document["nodes"]
    assert refreshed["edges"] == document["edges"]
    assert refreshed["metadata"]["source"]["sha256"] != document["metadata"]["source"]["sha256"]

    expanded = ImportOpenAPI(source, ["fleet/update"], id=7, include_inline=True)
    assert expanded["metadata"]["source"]["include_inline"] is True
    assert len(expanded["nodes"]) == 6 and len(expanded["edges"]) == 7
    body, = (n for n in expanded["nodes"] if n["metadata"].get("inline_body") == "response")
    assert body["label"] == "Response body\napplication/json"
    assert "response_status" not in body["metadata"]
    component = by_pointer["/components/responses/FleetUpdated"]
    declaration, = (e for e in expanded["edges"] if e["metadata"]["kind"] == "openapi-inline-body")
    assert (declaration["source"], declaration["target"]) == (component["id"], body["id"])
    assert declaration["metadata"]["references"] == [{
        "pointer": "/components/responses/FleetUpdated/content/application~1json/schema",
        "kind": "inline-body",
    }]
    nested, = (e for e in expanded["edges"] if e["source"] == body["id"])
    assert nested["target"] == vehicle["id"]


def test_contract_fails_closed_on_ambiguous_selection_or_non_json(tmp_path):
    source = tmp_path / "openapi.json"
    source.write_text('{"openapi":"3.1.0","paths":{},"paths":{}}', encoding="utf-8")
    with pytest.raises(ValueError, match="duplicate keys"):
        ImportOpenAPI(source, ["lookup"])
    source.write_text('openapi: 3.1.0', encoding="utf-8")
    with pytest.raises(ValueError, match="valid UTF-8 OpenAPI JSON"):
        ImportOpenAPI(source, ["lookup"])
    source.write_text('{"openapi":"3.0.3","paths":{}}', encoding="utf-8")
    with pytest.raises(ValueError, match="operations are missing"):
        ImportOpenAPI(source, ["lookup"])
    with pytest.raises(ValueError, match="distinct OpenAPI operation IDs"):
        ImportOpenAPI(source, ["lookup", "lookup"])
    with pytest.raises(ValueError, match="include_inline must be boolean"):
        ImportOpenAPI(source, ["lookup"], include_inline=1)
    source.write_text(json.dumps({"openapi": "3.0.3", "paths": {
        "/x": {"get": {"operationId": "lookup"}},
        "/y": {"get": {"operationId": "lookup"}},
    }}), encoding="utf-8")
    with pytest.raises(ValueError, match="more than one declaration"):
        ImportOpenAPI(source, ["lookup"])


@pytest.mark.parametrize(("version", "edge_count"), [("3.0.3", 0), ("3.1.0", 1)])
def test_intake_uses_schema_positions_for_the_openapi_version(tmp_path, version, edge_count):
    fixture = {"openapi": version, "paths": {"/records": {"get": {
        "operationId": "records",
        "responses": {"200": {"content": {"application/json": {
            "schema": {"prefixItems": [{"$ref": "#/components/schemas/Entry"}]},
        }}}},
    }}}, "components": {"schemas": {"Entry": {"type": "string"}},
                         "responses": {"Ignored": {"description": "Extension payload"}}}}
    fixture["paths"]["x-metadata"] = {"get": {"operationId": "records"}}
    fixture["paths"]["/records"]["get"]["responses"]["x-example"] = {"$ref": "#/components/responses/Ignored"}
    source = tmp_path / "records.json"
    source.write_text(json.dumps(fixture), encoding="utf-8")
    assert len(ImportOpenAPI(source, ["records"])["edges"]) == edge_count


def test_request_parameters_preserve_effective_scope_and_local_reference_chains(tmp_path):
    fixture = {
        "openapi": "3.1.0",
        "paths": {"/devices/{id}": {
            "parameters": [{"$ref": "#/components/parameters/Device"}, {
                "name": "filter", "in": "query", "schema": {"$ref": "#/components/schemas/DefaultFilter"},
            }],
            "get": {"operationId": "devices/get", "parameters": [
                {"$ref": "#/components/parameters/By%4Eame"},
                {"name": "filter", "in": "header", "schema": {"type": "string"}},
                {"name": "selection", "in": "cookie", "content": {"application/json": {
                    "schema": {"$ref": "#/components/schemas/Selected"},
                }}},
                {"name": "Content-Type", "in": "header", "schema": {"type": "string"}},
            ]},
            "post": {"operationId": "devices/post"},
        }},
        "components": {
            "parameters": {
                "Device": {"name": "id", "in": "path", "required": True, "schema": {"type": "string"}},
                "ByName": {"$ref": "#/components/parameters/Exact"},
                "Exact": {"name": "filter", "in": "query", "style": "form", "explode": False,
                          "schema": {"$ref": "#/components/schemas/Selected"}},
            },
            "schemas": {"DefaultFilter": {}, "Selected": {}},
        },
    }
    source = tmp_path / "parameters.json"
    source.write_text(json.dumps(fixture), encoding="utf-8")
    ids = ["devices/get", "devices/post"]
    body_only = ImportOpenAPI(source, ids)
    assert len(body_only["nodes"]) == 2 and body_only["edges"] == []
    doc = ImportOpenAPI(source, ids, include_parameters=True)
    assert "include_parameters" in Discover("ImportOpenAPI")["ImportOpenAPI"]
    assert doc["metadata"]["source"]["include_parameters"] is True
    by_pointer = {n["metadata"]["source_pointer"]: n for n in doc["nodes"]}
    root = "/paths/~1devices~1{id}"
    operation = by_pointer[root + "/get"]
    assert operation["metadata"]["parameter_list_complete"] is True
    assert operation["metadata"]["parameter_overrides"] == [{
        "pointer": root + "/parameters/1", "kind": "parameter", "scope": "path-item",
        "name": "filter", "in": "query", "overridden_by": root + "/get/parameters/0/$ref",
    }]
    assert [e["reason"] for e in operation["metadata"]["unresolved_references"]] == ["reserved_header_parameter"]
    by_id = {n["id"]: n["metadata"]["source_pointer"] for n in doc["nodes"]}
    outgoing = {by_id[e["target"]]: e["metadata"]["references"][0]
                for e in doc["edges"] if e["source"] == operation["id"]}
    assert set(outgoing) == {"/components/parameters/Device", "/components/parameters/ByName",
                             root + "/get/parameters/1", root + "/get/parameters/2"}
    assert outgoing["/components/parameters/Device"]["scope"] == "path-item"
    assert outgoing["/components/parameters/ByName"] == {
        "pointer": root + "/get/parameters/0/$ref", "scope": "operation",
        "kind": "parameter", "reference": "#/components/parameters/By%4Eame",
    }
    fallback, = (e for e in doc["edges"] if e["target"] == by_pointer[root + "/parameters/1"]["id"])
    assert fallback["source"] == by_pointer[root + "/post"]["id"]
    alias, = (e for e in doc["edges"] if e["source"] == by_pointer["/components/parameters/ByName"]["id"])
    assert alias["target"] == by_pointer["/components/parameters/Exact"]["id"]
    assert by_pointer["/components/parameters/Exact"]["metadata"]["explode"] is False
    assert any(ref["pointer"].endswith("/content/application~1json/schema/$ref")
               for e in doc["edges"] for ref in e["metadata"]["references"])
    saved = tmp_path / "editable.diagram.json"
    Save(doc, saved)
    assert Open(saved) == doc


def test_incomplete_parameter_scope_does_not_assert_inheritance_or_resolve_external_input(tmp_path):
    fixture = {
        "openapi": "3.0.3",
        "paths": {"/items/{id}": {
            "parameters": [{"name": "id", "in": "path", "required": True, "schema": {"type": "integer"}},
                           {"name": "wrong", "in": "path", "required": True, "schema": {"type": "string"}}],
            "get": {"operationId": "items/get", "parameters": [
                {"$ref": "https://example.invalid/parameters.json#/Filter"},
                {"$ref": "#/components/parameters/Cycle"},
            ]},
        }},
        "components": {"parameters": {"Cycle": {"$ref": "#/components/parameters/Cycle"}}},
    }
    source = tmp_path / "incomplete.json"
    source.write_text(json.dumps(fixture), encoding="utf-8")
    result = ImportOpenAPI(source, ["items/get"], include_parameters=True)
    assert len(result["nodes"]) == 2 and len(result["edges"]) == 1
    operation = result["nodes"][0]["metadata"]
    assert operation["parameter_list_complete"] is False
    assert {item["reason"] for item in operation["unresolved_references"]} == {
        "external_or_non_pointer_reference", "parameter_reference_cycle", "parameter_not_in_path_template",
    }
    evidence, = result["edges"][0]["metadata"]["references"]
    assert evidence["scope"] == "path-item" and evidence["inheritance"] == "unconfirmed"
    with pytest.raises(ValueError, match="include_parameters must be boolean"):
        ImportOpenAPI(source, ["items/get"], include_parameters=1)
    fixture["paths"]["/items/{id}"]["parameters"] *= 2
    source.write_text(json.dumps(fixture), encoding="utf-8")
    with pytest.raises(ValueError, match="Repeated OpenAPI parameter identity"):
        ImportOpenAPI(source, ["items/get"], include_parameters=True)
