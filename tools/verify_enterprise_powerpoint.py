"""Edit an Enterprise AI export in desktop PowerPoint, then verify it on reopen."""

import argparse
import json
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

from pywintypes import com_error

import win32com.client


def shapes(collection):
    for i in range(1, collection.Count + 1):
        shape = collection.Item(i)
        yield shape
        if shape.Type == 6:
            yield from shapes(shape.GroupItems)


def indexed(slide):
    result = {}
    for shape in shapes(slide.Shapes):
        if shape.Name in result:
            raise AssertionError(f"Duplicate Office shape name: {shape.Name}")
        result[shape.Name] = shape
    return result


def attached(items):
    result = {}
    for name, shape in items.items():
        if shape.Connector == -1:
            c = shape.ConnectorFormat
            assert c.BeginConnected == c.EndConnected == -1, name
            result[name] = (c.BeginConnectedShape.Name, c.EndConnectedShape.Name)
    return result


def text(shape):
    if shape.HasTextFrame == -1 and shape.TextFrame.HasText == -1:
        return shape.TextFrame.TextRange.Text
    return None


def source_payload(path):
    with ZipFile(path) as archive:
        return ElementTree.fromstring(archive.read("customXml/item1.xml")).text


def verify(app, source, output):
    heading = "DE node s:stage.training.title"
    assembly = "DE group s:bank.registry"
    connector = "DE edge s:flow.consumer.0"
    target = "DE node s:stage.consumers.item.1"
    kpi = "DE node s:kpi.accuracy.value"
    governance = "DE node s:governance.back"
    edited_path = output / "enterprise-office-edited.pptx"
    if edited_path.exists() or source == edited_path:
        raise FileExistsError(edited_path)
    original = sha256(source.read_bytes()).hexdigest()
    payload = source_payload(source)
    assert payload
    deck = app.Presentations.Open(str(source), -1, 0, 0)
    try:
        slide = deck.Slides.Item(1)
        initial = indexed(slide)
        connector_targets = attached(initial)
        names = set(initial)
        labels = {name: text(shape) for name, shape in initial.items()}
        width = 1600
        height = round(width * deck.PageSetup.SlideHeight / deck.PageSetup.SlideWidth)
        slide.Export(str(output / "before.png"), "PNG", width, height)
        assert "Model Training" in labels[heading]
        initial[heading].TextFrame.TextRange.Text = labels[heading].replace("Model Training", "Model Development")
        initial[kpi].TextFrame.TextRange.Text = "0.951"
        old_left = initial[assembly].Left
        initial[assembly].Left = old_left + 18
        initial[governance].Fill.Solid()
        initial[governance].Fill.ForeColor.RGB = 0x625631
        assert attached(initial) == connector_targets, "Moving a group detached a connector"
        link = initial[connector]
        site = link.ConnectorFormat.EndConnectionSite
        link.ConnectorFormat.EndDisconnect()
        link.ConnectorFormat.EndConnect(initial[target], site)
        expected = dict(connector_targets, **{connector: (connector_targets[connector][0], target)})
        assert attached(initial) == expected
        # SaveAs creates an evidence copy. The canonical source remains untouched.
        deck.SaveAs(str(edited_path), 24)
    finally:
        deck.Close()

    deck = app.Presentations.Open(str(edited_path), -1, 0, 0)
    try:
        slide = deck.Slides.Item(1)
        final = indexed(slide)
        assert set(final) == names
        changed = {name for name, shape in final.items() if text(shape) != labels[name]}
        assert changed == {heading, kpi}, changed
        assert "Model Development" in text(final[heading])
        assert text(final[kpi]) == "0.951"
        assert abs(final[assembly].Left - old_left - 18) < .05
        assert final[governance].Fill.ForeColor.RGB == 0x625631
        assert attached(final) == expected
        slide.Export(str(output / "reopened.png"), "PNG", width, height)
        assert sha256(source.read_bytes()).hexdigest() == original
        assert source_payload(edited_path) == payload
        return {
            "source_sha256": original,
            "canonical_payload_sha256": sha256(payload.encode("utf-8")).hexdigest(),
            "powerpoint_version": app.Version,
            "object_count": len(final),
            "attached_connectors": len(expected),
            "changed_labels": sorted(changed),
            "moved_group": assembly,
            "connector_destination": target,
            "recolored": governance,
            "edited_presentation": str(edited_path),
        }
    finally:
        deck.Close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("presentation", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    source, output = args.presentation.resolve(strict=True), args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    try:
        app = win32com.client.GetActiveObject("PowerPoint.Application")
        owned = False
    except com_error:
        app = win32com.client.Dispatch("PowerPoint.Application")
        owned = True
    try:
        result = verify(app, source, output)
        receipt = json.dumps(result, indent=2)
        (output / "office-acceptance.json").write_text(receipt + "\n", encoding="utf8")
        print(receipt)
    finally:
        if owned and app.Presentations.Count == 0:
            app.Quit()


if __name__ == "__main__":
    main()
