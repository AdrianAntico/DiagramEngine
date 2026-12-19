"""Publish a nested technical workflow with two repeatable typographic systems."""

from pathlib import Path
import runpy
import sys

from diagramengine import (
    DesignParams, DesignSpacingParams, Export, Node, NodeContentParams,
    NodeParams, NodeStyleParams, Restyle, Save, TypographyParams, Update,
)


def source_and_palette():
    coastal = runpy.run_path(str(Path(__file__).with_name("design-system.py")))
    source = coastal["diagram"]()
    preparation = Node("preparation", "Observation preparation",
                       NodeParams=NodeParams(x=-12, y=-6, width=636, height=508, shape="group", z_index=-20),
                       NodeStyleParams=NodeStyleParams(shadow=False))
    source = Update(source, nodes=[preparation])
    for identity in ("sources", "processing"):
        group = next(node for node in source["nodes"] if node["id"] == identity)
        geometry = group["NodeParams"] | {
            "parent": "preparation", "x": group["NodeParams"]["x"] + 12,
            "y": group["NodeParams"]["y"] + 6,
        }
        source = Update(source, target=identity, NodeParams=NodeParams(**geometry))
    decode = next(node for node in source["nodes"] if node["id"] == "decode")
    # Reserve room for both lines of the technical compartment in Office.
    source = Update(source, target="decode",
                    NodeParams=NodeParams(**(decode["NodeParams"] | {"height": 138})),
                    NodeContentParams=NodeContentParams(kind="service",
                                                       details="UTC / station key\nSource retained"))
    snapshot = next(node for node in source["nodes"] if node["id"] == "snapshot")
    source = Update(source, target="snapshot", label="Release bundle",
                    NodeParams=NodeParams(**(snapshot["NodeParams"] | {"width": 230})),
                    NodeContentParams=NodeContentParams(kind="service", details="Manifest"))
    return source, coastal["designs"]()


def typography_systems():
    return {
        "editorial": DesignParams(
            typography=TypographyParams(body_size=16, scale=1.24, font_family="Arial",
                                        heading_family="Georgia", annotation_family="Arial"),
            spacing=DesignSpacingParams(gap=34, rank_gap=68, padding=24, header=50),
        ),
        "instrument": DesignParams(
            typography=TypographyParams(body_size=16, scale=1.18, font_family="Segoe UI",
                                        heading_family="Segoe UI", annotation_family="Consolas"),
            spacing=DesignSpacingParams(gap=24, rank_gap=52, padding=22, header=44),
        ),
    }


def witness():
    source, palettes = source_and_palette()
    for (name, system), palette in zip(typography_systems().items(), palettes):
        colored = Restyle(source, palette, preserve_nodes=[1])
        uniform = Restyle(colored, DesignParams(
            typography=TypographyParams(body_size=16, scale=1, font_family="Arial",
                                        heading_weight=600)
        ), preserve_nodes=[1])
        yield name, uniform, Restyle(uniform, system, preserve_nodes=[1])


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    for name, before, after in witness():
        Save(before, folder / f"{name}-before.diagram.json")
        Export(before, folder / f"{name}-before.html", mode="reader")
        Save(after, folder / f"{name}.diagram.json")
        Export(after, folder / f"{name}.html", mode="reader")
        Export(after, folder / f"{name}.pptx")
