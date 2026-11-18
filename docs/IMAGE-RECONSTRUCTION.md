# Image reconstruction

Diagram Studio separates image interpretation, validated reconstruction and editing. The offline flowchart reader, a local Ollama vision model, and a structured proposal file all use the same conversion to native nodes, groups, ports and edges.

## Interpret and preview from the command line

Install DiagramEngine with its optional `reconstruction` dependencies for the offline reader. The Ollama and proposal-file paths use the standard library and DiagramEngine. Arrange requires a compatible Node runtime.

```powershell
python -m diagramengine.vision schema
python -m diagramengine.vision models
python -m diagramengine.vision preview flowchart.png preview.json --provider raster
python -m diagramengine.vision preview flowchart.png model-preview.json --provider ollama --model llava:latest
python -m diagramengine.vision preview proposal.json imported-preview.json --provider proposal
```

Choose a new output file. The output contains `faithful` and, when layout is available, `redesign`. Each contains a validated native `diagram` and matching generated Python `source`. Use `diagramengine.Save(result["faithful"]["diagram"], "editable.json")` for an individual native file. In Studio, **Generate preview** displays both modes and **Apply preview** applies the selected mode. Changing the project during interpretation requires a fresh preview. The preview itself does not apply edits.

## What the interpreters can read

- **Offline raster** reads clean light-background outlined rectangular boxes, clear containment, and straight horizontal or vertical paths with discernible arrowheads. The PNG, JPEG or WebP decoder bounds image size. Windows OCR uses the system's installed languages and supplies editable text with review notes. A plain line without reliable direction evidence is omitted. When OCR is unavailable, the box remains editable with a note for its missing label.
- **Local Ollama** reads an explicit image on the local machine. Studio sends the selected raster bytes to the installed service at `127.0.0.1:11434` only on request. There is no hosted endpoint or credential in the adapter. Installed model output is treated as a proposal. Check all labels, geometry and relationships in the preview. The legacy LLaVA model tested during this work misread labels, box coordinates and a branch, and its response was refused.
- **Structured proposal** accepts the same shape from a different interpreter. Export the schema using `python -m diagramengine.vision schema`. A proposal contains `title`, `nodes`, and `connections`. Optional fields include visible enclosure, colors, anchor sides and offsets, route bends and uncertainty notes. Use absolute image coordinates and explicit typed endpoints. Images, executable content and arbitrary metadata are outside this interchange.

Faithful uses observed geometry, native typed identities and specific endpoint anchors when supplied. Redesign uses the native layout on the confirmed relationships, then restores the uncertain connections for review. Routes, styles and spacing may change. After reflow, confirmed connections between separated sibling shapes can move their inferred anchors to facing sides while keeping offsets and endpoint identities. Uncertain, overlapping, cross-container and self-loop attachments retain their inferred anchors. Both modes are independent editable native documents. Compare displays them as read-only previews until the user applies one. The source raster stays a project reference.

The raster route was checked on newly generated digital references with known labels and connector directions. Photo, sketch, free-form curve, and arbitrary architecture recognition remain outside the verified scope. The broader proposal contract can carry an interpreter's result for these sources, subject to validation and human review.
