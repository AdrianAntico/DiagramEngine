"""Explicit, allowlisted optional operations for installed R clients."""
import json
import sys
from pathlib import Path
import diagramengine as de

OPERATIONS = frozenset("""
PublishSource RenderPreview ComparePreviews ExploreLayouts InspectPreview ExportReviewedDiagram
ImportPythonSource ImportJavaScriptSource ImportPythonProject ImportRPackageSource ImportPDFNavigation
ImportOpenAPI ImportSQLiteSchema ImportCompose ImportNpmLock ImportGoModule ReconstructRaster
""".split())


def execute(operation, arguments):
    if operation not in OPERATIONS:
        raise ValueError("Unknown DiagramEngine worker operation")
    for name in ("PublicationParams", "SourceDeliveryParams"):
        settings = arguments.get(name)
        if settings is not None:
            if name == "PublicationParams" and settings.get("editorial"):
                editorial = settings["editorial"]
                for style in ("heading_style", "context_style"):
                    if editorial.get(style):
                        editorial[style] = de.NodeStyleParams(**editorial[style])
                settings["editorial"] = de.PublicationEditorialParams(**editorial)
            arguments[name] = getattr(de, name)(**settings)
    for key in ("region", "formats"):
        if arguments.get(key) is not None:
            arguments[key] = tuple(arguments[key])
    result = getattr(de, operation)(**arguments)
    if operation == "InspectPreview":
        Path(sys.argv[3]).write_bytes(result.pop("png"))
    return result


if __name__ == "__main__":
    try:
        request = json.loads(Path(sys.argv[1]).read_text("utf8"))
        result = execute(**request)
        target = Path(sys.argv[2])
        if request["operation"].startswith("Import"):
            de.Save(result, target)
        else:
            if request["operation"] == "ReconstructRaster":
                de.Save(result.pop("document"), target.with_suffix(".diagram.json"))
            target.write_text(json.dumps(result, allow_nan=False), encoding="utf8")
    except Exception as error:
        sys.exit(str(error))
