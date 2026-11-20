from hashlib import sha256
import json

import pytest

from diagramengine import Code, Open, ReconcileRevisions, Save, Update
from diagramengine.npm_lock_source import ImportNpmLock
from diagramengine.params import NodeParams, NodeStyleParams


def write_lock(path, packages, version=3):
    path.write_bytes(json.dumps({"lockfileVersion": version, "packages": packages}).encode("utf-8"))
    return path


def nodes_by_location(diagram):
    return {node["metadata"]["package_location"]: node for node in diagram["nodes"]}


def edges_by_location(diagram):
    return {(edge["metadata"]["from_location"], edge["metadata"]["to_location"]): edge
            for edge in diagram["edges"]}


def observations(diagram, location=""):
    return {item["dependency"]: item for item in nodes_by_location(diagram)[location]["metadata"]["unresolved_dependencies"]}


def test_real_install_locations_prefer_nested_slots_and_preserve_hoisted_and_aliased_packages(tmp_path):
    content = {
        "": {"name": "shop", "version": "1.0.0", "dependencies": {"api": "^1", "@org/peer": "^4"}},
        "node_modules/@org/peer": {"version": "4.0.0"},
        "node_modules/api": {
            "version": "1.2.0",
            "dependencies": {"adapter": "^1", "@org/peer": "^2", "storage": "npm:@org/driver@^3"},
        },
        "node_modules/api/node_modules/@org/peer": {"version": "2.0.0"},
        "node_modules/api/node_modules/storage": {"name": "@org/driver", "version": "3.2.1"},
        "node_modules/adapter": {"version": "1.5.0", "dependencies": {"@org/peer": "^4"}},
    }
    path = write_lock(tmp_path / "package-lock.json", content, version=2)
    diagram = ImportNpmLock(path, id=12)
    actual = edges_by_location(diagram)
    assert set(actual) == {
        ("", "node_modules/@org/peer"),
        ("", "node_modules/api"),
        ("node_modules/adapter", "node_modules/@org/peer"),
        ("node_modules/api", "node_modules/api/node_modules/@org/peer"),
        ("node_modules/api", "node_modules/api/node_modules/storage"),
        ("node_modules/api", "node_modules/adapter"),
    }
    first = nodes_by_location(diagram)["node_modules/@org/peer"]
    second = nodes_by_location(diagram)["node_modules/api/node_modules/@org/peer"]
    assert first["id"] != second["id"]
    assert first["metadata"]["locked_version"] == "4.0.0"
    assert second["metadata"]["locked_version"] == "2.0.0"
    assert second["label"].endswith("nested in api")
    assert actual["node_modules/api", "node_modules/api/node_modules/storage"]["metadata"]["declarations"] == [{
        "dependency": "storage",
        "kind": "required",
        "pointer": "/packages/node_modules~1api/dependencies/storage",
        "selector": "npm:@org/driver@^3",
        "recorded_location": "node_modules/api/node_modules/storage",
    }]
    assert diagram["metadata"]["npm_lock_source"]["sha256"] == sha256(path.read_bytes()).hexdigest()
    assert diagram["metadata"]["npm_lock_source"]["lockfile_version"] == 2
    assert diagram["id"] == 12 and type(diagram["id"]) is int

    native = tmp_path / "native.diagram.json"
    Save(diagram, native)
    assert Open(native) == diagram
    generated = {}
    exec(Code(diagram, "python"), generated)
    assert generated["diagram"] == diagram


def test_review_only_declarations_are_not_misrepresented_as_edges_or_secret_bearers(tmp_path):
    content = {
        "": {
            "name": "app",
            "dependencies": {
                "bad": "^2",
                "file": "file:../../omit-me",
                "link": "^1",
                "network": "https://never-copy:url-key@packages.example/secured.tar",
                "missing": "*",
                "option": "^1",
                "workspace": "workspace:*",
            },
            "optionalDependencies": {"option": "^2"},
            "devDependencies": {"checker": "^5"},
            "peerDependencies": {"peer": "^3"},
            "peerDependenciesMeta": {"peer": {"optional": True}},
        },
        "node_modules/bad": {"name": "actual", "version": "2.0.0"},
        "node_modules/file": {"version": "3.0.0"},
        "node_modules/link": {
            "link": True, "resolved": "private-link-path", "dependencies": {"missing": "*"},
        },
        "node_modules/network": {"version": "1.0.0", "resolved": "never-copy-resolved", "integrity": "never-copy-integrity"},
        "node_modules/workspace": {"link": True, "resolved": "private-link-path"},
        "node_modules/option": {"version": "2.1.0", "optional": True},
        "node_modules/checker": {"version": "5.0.0", "dev": True},
        "node_modules/peer": {"version": "3.0.0"},
    }
    path = write_lock(tmp_path / "package-lock.json", content)
    diagram = ImportNpmLock(path)
    assert set(edges_by_location(diagram)) == {("", "node_modules/option")}
    reasons = {name: record["reason"] for name, record in observations(diagram).items()}
    assert reasons == {
        "bad": "package_name_differs_or_unrecorded",
        "file": "external_or_unrecognized_selector",
        "link": "linked_record_not_followed",
        "network": "external_or_unrecognized_selector",
        "missing": "package_not_recorded",
        "option": "shadowed_by_optional",
        "workspace": "external_or_unrecognized_selector",
        "checker": "development_view_disabled",
        "peer": "peer_resolution_not_inferred",
    }
    assert observations(diagram)["peer"]["peer_optional"] is True
    assert observations(diagram)["link"]["recorded_location"] == "node_modules/link"
    assert edges_by_location(diagram)["", "node_modules/option"]["EdgeStyleParams"]["dash"] == "dashed"
    assert nodes_by_location(diagram)["node_modules/option"]["metadata"]["flags"] == {"optional": True}
    native_text = json.dumps(diagram)
    assert all(secret not in native_text for secret in ("never-copy", "omit-me", "private-link-path"))
    disabled = ImportNpmLock(path, include_dev=True, include_optional=False)
    assert set(edges_by_location(disabled)) == {("", "node_modules/checker")}
    option_review = [item for item in nodes_by_location(disabled)[""]["metadata"]["unresolved_dependencies"]
                     if item["dependency"] == "option"]
    assert {item["reason"] for item in option_review} == {"shadowed_by_optional", "optional_view_disabled"}
    linked = ImportNpmLock(path, ["node_modules/link"])
    assert nodes_by_location(linked)["node_modules/link"]["metadata"]["linked"] is True
    assert not observations(linked, "node_modules/link") and not linked["edges"]


def test_link_does_not_fall_back_to_other_install_slot(tmp_path):
    content = {
        "": {},
        "node_modules/app": {"dependencies": {"adapter": "*"}},
        "node_modules/app/node_modules/adapter": {"link": True, "resolved": "packages/adapter"},
        "node_modules/adapter": {"version": "1.0.0"},
        "packages/adapter": {"name": "adapter", "version": "2.0.0", "dependencies": {"app": "*"}},
    }
    path = write_lock(tmp_path / "package-lock.json", content)
    document = ImportNpmLock(path, ["node_modules/app", "packages/adapter"])
    assert set(edges_by_location(document)) == {("packages/adapter", "node_modules/app")}
    assert observations(document, "node_modules/app")["adapter"]["recorded_location"] == (
        "node_modules/app/node_modules/adapter"
    )


def test_revisions_refresh_locked_version_without_discarding_reviewed_design(tmp_path):
    path = tmp_path / "package-lock.json"
    content = {"": {"name": "app", "dependencies": {"lib": "*"}}, "node_modules/lib": {"version": "1.0.0"}}
    base = ImportNpmLock(write_lock(path, content))
    node = nodes_by_location(base)["node_modules/lib"]
    reviewed = Update(base, node["id"], NodeParams=NodeParams(x=320, y=140),
                      NodeStyleParams=NodeStyleParams(fill="#862558"))
    content["node_modules/lib"]["version"] = "2.0.0"
    incoming = ImportNpmLock(write_lock(path, content))
    result = ReconcileRevisions(base, reviewed, incoming)
    assert result["status"] == "ready"
    updated = nodes_by_location(result["document"])["node_modules/lib"]
    assert updated["id"] == node["id"]
    assert updated["NodeParams"]["x"] == 320 and updated["NodeParams"]["y"] == 140
    assert updated["NodeStyleParams"]["fill"] == "#862558"
    assert updated["label"] == "lib\n2.0.0"
    assert updated["metadata"]["locked_version"] == "2.0.0"
    assert edges_by_location(result["document"]) == edges_by_location(base)


@pytest.mark.parametrize(
    "raw, error",
    [
        (b'{"lockfileVersion":1,"packages":{"":{}}}', "lockfileVersion 2 or 3"),
        (b'{"lockfileVersion":2.0,"packages":{"":{}}}', "lockfileVersion 2 or 3"),
        (b'{"lockfileVersion":3,"packages":{"node_modules/sample":{}}}', "root record"),
        (b'{"lockfileVersion":3,"packages":{"":{},"../escape":{}}}', "canonical relative locations"),
        (b'{"lockfileVersion":3,"packages":{"":{},"bad//slot":{}}}', "canonical relative locations"),
        (b'{"lockfileVersion":3,"packages":{"":{},"/absolute":{}}}', "canonical relative locations"),
        (b'{"lockfileVersion":3,"packages":{"":{},"node_modules/a":{},"node_modules/a":{}}}', "duplicate JSON"),
        (b'{"lockfileVersion":3,"packages":{"":{"link":"false"}}}', "flags must be booleans"),
        (b'{"lockfileVersion":3,"packages":{"":{"dependencies":{"a":0}}}}', "require names and string"),
        (b'{"lockfileVersion":3,"packages":{"":{}},"extra":NaN}', "finite JSON numbers"),
        (b"\xff", "valid UTF-8"),
    ],
)
def test_refuses_invalid_lockfiles_with_actionable_errors(tmp_path, raw, error):
    path = tmp_path / "package-lock.json"
    path.write_bytes(raw)
    with pytest.raises(ValueError, match=error):
        ImportNpmLock(path)


def test_refuses_invalid_scope_options_and_unbounded_views(tmp_path):
    content = {"": {"dependencies": {f"pkg-{i}": "*" for i in range(257)}}}
    content.update({f"node_modules/pkg-{i}": {"version": "1.0.0"} for i in range(257)})
    path = write_lock(tmp_path / "package-lock.json", content)
    with pytest.raises(ValueError, match="use narrower package_paths"):
        ImportNpmLock(path)
    with pytest.raises(ValueError, match="existing npm lockfile records"):
        ImportNpmLock(path, ["pkg-1"])
    with pytest.raises(ValueError, match="distinct"):
        ImportNpmLock(path, ["node_modules/pkg-1", "node_modules/pkg-1"])
    with pytest.raises(ValueError, match="booleans"):
        ImportNpmLock(path, include_dev=1)
    with pytest.raises(ValueError, match="local regular"):
        ImportNpmLock(tmp_path)
    assert len(ImportNpmLock(path, ["node_modules/pkg-1"])["nodes"]) == 1
