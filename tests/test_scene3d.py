"""Host scene3d checks. test_scene3d_doc_snippets runs every Python and R fence in docs/SCENE3D.md."""
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from scene3d import (
    code_roundtrips, constructor_type_errors, execute_doc_snippets, export_invalid_writes_nothing,
    m2_envelope_refused, mesh_imports, open_save_roundtrip, r_and_python_match_fixtures,
    sheet_exports, validate_empty)


def test_r_and_python_save_match_fixtures():
    with tempfile.TemporaryDirectory() as temp:
        r_and_python_match_fixtures(temp)


def test_open_save_roundtrip():
    with tempfile.TemporaryDirectory() as temp:
        open_save_roundtrip(Path(temp) / "round.scene3d.json")


def test_m2_envelope_refused():
    with tempfile.TemporaryDirectory() as temp:
        m2_envelope_refused(temp)


def test_constructor_type_errors():
    constructor_type_errors()


def test_validate_empty_object_has_a_code():
    code = validate_empty()
    assert isinstance(code, str) and code


def test_export_invalid_scene_writes_nothing():
    with tempfile.TemporaryDirectory() as temp:
        export_invalid_writes_nothing(Path(temp) / "invalid.html")


def test_scene3d_code_roundtrip():
    with tempfile.TemporaryDirectory() as temp:
        counts = code_roundtrips(temp)
    assert counts == {"round_trip": 40, "host_parity": 4, "refusal": 6, "schema_fields": 141}


def test_scene3d_mesh_import():
    with tempfile.TemporaryDirectory() as temp:
        counts = mesh_imports(temp)
    assert counts == {"step_triangles": 12, "glb_triangles": 12, "gltf_triangles": 12}


def test_scene3d_sheet_export():
    with tempfile.TemporaryDirectory() as temp:
        counts = sheet_exports(temp)
    assert counts == {"parity": 12, "fixtures": 3, "follow": 1, "refusal": 2}


def test_scene3d_doc_snippets():
    execute_doc_snippets()
