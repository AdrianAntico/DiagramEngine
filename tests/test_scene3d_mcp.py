"""MCP scene3d tools call the public constructors, Code, ValidateScene3D, and Export."""
import asyncio
import json
import os
from pathlib import Path
import sys

import pytest

import diagramengine as de
from diagramengine._scene3d_agent import edit_scene3d, rebuild_scene3d
from diagramengine.scene3d import scene3d_canonical_json

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "tests" / "fixtures" / "scene3d"
NAMES = ("fourbar", "single", "ls1")


def _load(name):
    path = FIXTURES / f"{name}.scene3d.json"
    return path.read_text(encoding="utf-8"), json.loads(path.read_text(encoding="utf-8"))


def test_scene3d_constructors_rebuild_fixture_records():
    for name in NAMES:
        raw, scene = _load(name)
        assert scene3d_canonical_json(rebuild_scene3d(scene)) == raw
        assert scene3d_canonical_json(edit_scene3d(scene, {})) == raw
    raw, scene = _load("fourbar")
    edited = edit_scene3d(scene, {"meta": {"subtitle": "agent"}})
    assert edited["meta"]["subtitle"] == "agent"
    assert edited["meta"]["title"] == scene["meta"]["title"]
    assert scene3d_canonical_json(edited) != raw
    broken = json.loads(raw)
    broken["parts"][0]["geometry"][0]["glow"] = None
    with pytest.raises(ValueError, match="constructors omit"):
        rebuild_scene3d(broken)
    marked = json.loads(raw)
    marked["$schema"] = "nope"
    with pytest.raises(ValueError, match="unsupported field \\$schema"):
        rebuild_scene3d(marked)
    part_id = scene["parts"][0]["id"]
    with pytest.raises(ValueError, match="cannot remove and replace"):
        edit_scene3d(scene, {"remove_parts": [part_id], "parts": [scene["parts"][0]]})
    with pytest.raises(ValueError, match="include home"):
        edit_scene3d(scene, {"remove_cameras": ["home"]})


def _demo():
    return {
        "meta": {"id": "demo", "title": "Demo", "units": "mm"},
        "materials": {"steel": {"color": "#9da3ab", "metal": 0.9, "gloss": 80}},
        "assemblies": [{"id": "root", "label": "Demo"}],
        "parts": [{
            "id": "shaft", "label": "Shaft", "parent": "root", "material": "steel",
            "geometry": [{"type": "cylinder", "radius": 10, "z0": -50, "z1": 50}],
            "drill_down": [{"kind": "focus"}],
        }],
        "cameras": {"home": {"az_deg": 35, "el_deg": 20}},
    }


def _direct_demo(subtitle=None):
    meta = de.Scene3DMetaParams("demo", "Demo", "mm", subtitle=subtitle)
    return de.Scene3D(
        meta,
        {"steel": de.Scene3DMaterialParams("#9da3ab", 0.9, 80)},
        [de.Scene3DAssembly("root", "Demo")],
        [de.Scene3DPart(
            "shaft", "Shaft", "root", "steel", [de.Scene3DCylinder(10, -50, 50)],
            drill_down=[de.Scene3DDrillFocus()],
        )],
        {"home": de.Scene3DCamera(35, 20)},
    )


def test_scene3d_mcp_creates_edits_inspects_renders_and_exports(tmp_path):
    mcp = pytest.importorskip("mcp")
    from mcp.client.stdio import stdio_client

    for name in NAMES:
        (tmp_path / f"{name}.scene3d.json").write_bytes((FIXTURES / f"{name}.scene3d.json").read_bytes())
    (tmp_path / "meshes").mkdir()
    (tmp_path / "meshes" / "cube-mm.step").write_bytes((FIXTURES / "meshes" / "cube-mm.step").read_bytes())
    original = (tmp_path / "fourbar.scene3d.json").read_bytes()
    env = dict(os.environ)
    env["PYTHONPATH"] = str(ROOT / "python")
    env.pop("DIAGRAMENGINE_PYTHON", None)

    async def check():
        parameters = mcp.StdioServerParameters(
            command=sys.executable, args=["-m", "diagramengine", "--workspace", str(tmp_path), "mcp"],
            env=env,
        )
        async with mcp.Client(stdio_client(parameters, errlog=sys.stderr), read_timeout_seconds=120) as client:
            names = {tool.name for tool in (await client.list_tools()).tools}
            assert {"scene3d_create", "scene3d_edit", "scene3d_inspect", "scene3d_render", "scene3d_export", "scene3d_import", "diagram_create"} <= names
            missing = await client.call_tool("scene3d_inspect", {})
            assert missing.is_error and "Invalid tool arguments" in str(missing.content)
            created = await client.call_tool("scene3d_create", _demo())
            assert not created.is_error, created.content
            scene = created.structured_content["scene"]
            assert created.structured_content["validation"]["ok"] is True
            assert scene3d_canonical_json(scene) == scene3d_canonical_json(_direct_demo())
            other = await client.call_tool("scene3d_create", {**_demo(), "meta": {"id": "other", "title": "Other", "units": "mm"}})
            assert not other.is_error, other.content
            assert other.structured_content["scene"]["meta"]["id"] == "other"
            assert scene["meta"]["id"] == "demo"
            bad_color = await client.call_tool("scene3d_create", {
                **_demo(), "materials": {"steel": {"color": "#xyzxyz"}},
            })
            assert not bad_color.is_error, bad_color.content
            assert bad_color.structured_content["validation"]["ok"] is False
            edited = await client.call_tool("scene3d_edit", {"scene": scene, "meta": {"subtitle": "Edited"}})
            assert not edited.is_error, edited.content
            assert scene3d_canonical_json(edited.structured_content["scene"]) == scene3d_canonical_json(_direct_demo("Edited"))
            lined = await client.call_tool("scene3d_edit", {"scene": edited.structured_content["scene"], "views2d": [{
                "id": "front", "title": "FRONT", "view_box": [0, 0, 100, 80],
                "elements": [{"type": "line", "from": [0, 0], "to": [40, 0]}],
            }]})
            assert not lined.is_error, lined.content
            assert lined.structured_content["scene"]["views2d"][0]["elements"][0]["from"] == [0, 0]
            inspected = await client.call_tool("scene3d_inspect", {"scene": "fourbar.scene3d.json"})
            assert not inspected.is_error, inspected.content
            report = inspected.structured_content
            assert report["validation"]["ok"] is True
            assert report["code_error"] is None and "Scene3D(" in report["code"]
            assert any(item["id"] == "crank" for item in report["parts"])
            assert report["views2d"] and report["joints"]
            same = await client.call_tool("scene3d_edit", {"scene": "fourbar.scene3d.json"})
            assert not same.is_error, same.content
            stored = (tmp_path / "fourbar.scene3d.json").read_text(encoding="utf-8")
            assert scene3d_canonical_json(same.structured_content["scene"]) == stored
            assert (tmp_path / "fourbar.scene3d.json").read_bytes() == original
            refused = await client.call_tool("scene3d_export", {"scene": scene, "path": "bare.svg", "format": "svg"})
            assert refused.is_error and "no views2d" in str(refused.content)
            assert not (tmp_path / "bare.svg").exists()
            for path, reason in (("..\\outside.svg", "escapes"), ("C:/outside.svg", "absolute")):
                failure = await client.call_tool("scene3d_render", {"scene": scene, "path": path})
                assert failure.is_error and reason in str(failure.content)
            native = await client.call_tool("scene3d_render", {"scene": {"format": "DiagramEngineScene3D", "version": 2}, "path": "bad.html"})
            assert native.is_error and "Unsupported DiagramEngine scene3d" in str(native.content)
            rendered = await client.call_tool("scene3d_render", {"scene": "fourbar.scene3d.json", "path": "fourbar.html"})
            assert not rendered.is_error, rendered.content
            html = (tmp_path / "fourbar.html").read_text(encoding="utf-8")
            assert 'id="de-scene3d-spec"' in html and "DiagramEngine 8.0.0 scene3d 1" in html
            assert "Render does not embed scene3d" not in html
            exported = {}
            for fmt, name in (("svg", "fourbar.svg"), ("pdf", "fourbar.pdf"), ("pptx", "fourbar.pptx"), ("json", "fourbar-copy.scene3d.json")):
                result = await client.call_tool("scene3d_export", {"scene": "fourbar.scene3d.json", "path": name, "format": fmt})
                assert not result.is_error, result.content
                exported[fmt] = tmp_path / name
                assert exported[fmt].stat().st_size == result.structured_content["bytes"]
            assert 'patternUnits="userSpaceOnUse"' in exported["svg"].read_text(encoding="utf-8")
            pdf = exported["pdf"].read_bytes()
            assert pdf.startswith(b"%PDF") and b"/PatternType 1" in pdf
            assert not (tmp_path / "fourbar.diagram.json").exists()
            from zipfile import ZipFile
            with ZipFile(exported["pptx"]) as deck:
                slide = deck.read("ppt/slides/slide1.xml").decode("utf-8")
            assert "-hatch" in slide and "a:pattFill" not in slide
            assert exported["json"].read_text(encoding="utf-8") == stored
            blocked = await client.call_tool("diagram_export", {"document": scene, "path": "native.svg", "format": "svg"})
            assert blocked.is_error and "Invalid tool arguments" in str(blocked.content)
            home = await client.call_tool("scene3d_edit", {"scene": "fourbar.scene3d.json", "remove_cameras": ["home"]})
            assert home.is_error and "include home" in str(home.content)
            imported = await client.call_tool("scene3d_import", {"path": "meshes/cube-mm.step"})
            assert not imported.is_error, imported.content
            body = imported.structured_content
            assert body["triangles"] == 12 and body["source_unit"] == "mm" and body["unit_basis"] == "declared"
            assert body["unsupported"] == [] and body["scale"] == 1
            assert body["mesh"]["src"] == "meshes/cube-mm.step" and body["mesh"]["format"] == "step"
            assert len(body["mesh"]["geometry"]["indices"]) == 36
            loaded = await client.call_tool("scene3d_create", {
                **_demo(),
                "parts": [{
                    "id": "block", "label": "Block", "parent": "root", "material": "steel",
                    "geometry": [{
                        "type": "mesh", "src": "meshes/cube-mm.step", "format": "step",
                        "bounds": {"min": [0, 0, 0], "max": [1, 1, 0]},
                        "geometry": {
                            "positions": [0, 0, 0, 1, 0, 0, 0, 1, 0],
                            "indices": [0, 1, 2],
                            "normals": [0, 0, 1, 0, 0, 1, 0, 0, 1],
                        },
                    }],
                }],
            })
            assert not loaded.is_error, loaded.content
            assert loaded.structured_content["validation"]["ok"] is True
            assert not any(item["code"] == "W_MESH_PLACEHOLDER" for item in loaded.structured_content["validation"]["warnings"])

    asyncio.run(check())
