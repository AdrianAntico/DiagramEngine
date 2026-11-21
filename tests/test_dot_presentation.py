"""Map the DOT presentation attributes emitted by common build tools."""

import pytest

from diagramengine import Import, Open, Save


def read(tmp_path, source):
    path = tmp_path / "build.gv"
    path.write_text(source, encoding="utf-8")
    return Import(path, format="dot")


def test_dot_fonts_minimum_height_and_arrowless_direction(tmp_path):
    diagram = read(tmp_path, """
        digraph build {
            fontname="Helvetica,Arial,sans-serif"
            label="Build topology"
            rankdir=LR
            node [fontname="Arial", fontsize=10, height=0.25]
            edge [fontname="Verdana", fontsize=11]
            "//lib:src"
            "compile" [label="  compile", fontname="Courier New"]
            "target" [label="target", height=0.5]
            "//lib:src" -> "compile" [label="  input", arrowhead=none]
            "compile" -> "target" [label="link", arrowhead=normal]
        }
    """)
    assert diagram["ThemeParams"]["font_family"] == "Helvetica,Arial,sans-serif"
    assert diagram["title"] == "Build topology" and diagram["LayoutParams"]["direction"] == "LR"
    nodes = {node["metadata"].get("interchange", {}).get("sourceId", node["id"]): node
             for node in diagram["nodes"]}
    assert [nodes[name]["label"] for name in ("//lib:src", "compile", "target")] == [
        "//lib:src", "  compile", "target",
    ]
    assert nodes["//lib:src"]["NodeParams"]["height"] == 30
    assert nodes["target"]["NodeParams"]["height"] == 48
    assert nodes["compile"]["NodeStyleParams"]["font_family"] == "Courier New"
    assert nodes["target"]["NodeStyleParams"]["font_size"] == 10
    assert nodes["target"]["NodeStyleParams"]["font_family"] == "Arial"
    original = nodes["//lib:src"]
    assert original["id"].startswith("dot:") and original["metadata"]["interchange"]["sourceId"] == "//lib:src"
    first, last = diagram["edges"]
    assert (first["source"], first["target"], first["label"]) == (original["id"], "compile", "  input")
    assert first["EdgeParams"]["direction"] == last["EdgeParams"]["direction"] == "directed"
    assert first["EdgeParams"]["arrowhead"] == "none" and last["EdgeParams"]["arrowhead"] == "triangle"
    assert first["EdgeStyleParams"]["font_family"] == "Verdana"
    assert last["EdgeStyleParams"]["font_size"] == 11
    destination = tmp_path / "build.diagram.json"
    Save(diagram, destination)
    assert Open(destination) == diagram


def test_dot_graph_font_keeps_node_and_edge_default_scopes(tmp_path):
    diagram = read(tmp_path, 'digraph { fontname="Courier New"; a -> b [label="text"]; }')
    assert diagram["ThemeParams"]["font_family"] == "Courier New"
    assert all(n["NodeStyleParams"]["font_family"] != "Courier New" for n in diagram["nodes"])
    assert diagram["edges"][0]["EdgeStyleParams"]["font_family"] != "Courier New"


def test_dot_remapping_retains_literals_and_refuses_to_overwrite_native_ids(tmp_path):
    def mapped(diagram):
        return {node["metadata"].get("interchange", {}).get("sourceId", node["id"]): node["id"]
                for node in diagram["nodes"]}

    first = mapped(read(tmp_path, 'digraph { "/source/a" -> " /source/a "; }'))
    assert len(set(first.values())) == 2
    assert first == mapped(read(tmp_path, 'digraph { " /source/a "; "/source/a" -> " /source/a "; }'))
    existing = first["/source/a"]
    collision = read(tmp_path, f'digraph {{ "{existing}"; "/source/a" -> "{existing}"; }}')
    imported = mapped(collision)
    assert imported[existing] == existing
    assert imported["/source/a"] != existing
    assert collision["edges"][0]["source"] == imported["/source/a"]


@pytest.mark.parametrize(("declaration", "error"), [
    ('a -> b [arrowhead=diamond];', "Unsupported DOT arrowhead"),
    ('a -> b [dir=both,arrowhead=none];', "Asymmetric DOT arrowheads"),
    ('a [height=0.25,fixedsize=true];', "Unsupported DOT node property: fixedsize"),
    ('a [height=-3];', "DOT height must be positive"),
    ('a -> b [fontsize=1000];', "font_size"),
    ('fontname="http://example.com/remote-font"; a;', "font_family"),
    ('a -> b [URL="https://example.com/"];', "Unsupported DOT edge property: URL"),
])
def test_dot_refuses_unsupported_presentations(tmp_path, declaration, error):
    with pytest.raises(ValueError, match=error):
        read(tmp_path, f"digraph {{ {declaration} }}")
