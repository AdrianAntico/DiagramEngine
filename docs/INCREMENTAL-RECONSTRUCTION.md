# Incremental image reconstruction

In Diagram Studio, paste a copied image, drop a PNG, JPEG or WebP file into the Image workspace, or use **Add files**. Choose **Convert image**. Studio shows the first native draft while refinement runs locally. **Stop and edit draft** keeps the best draft already found. **Use this diagram** applies the draft as one undoable project edit. The original reference stays with the project. Open **Review findings** when you want to examine a connection, shape, or label. You can edit and use the draft with findings still open.

The standard workflow uses the installed raster reader and native renderer. It runs offline with Pillow, NumPy, and a local OCR installation where available. Pixel feedback uses Playwright with an installed Chrome or Edge browser on Windows or a configured Playwright Chromium runtime. With no compatible browser, Studio can still offer its initial editable interpretation. No hosted model, API key or separate agent is needed.

## Source, draft, and evidence

The reader takes one immutable source image and produces a JSON description with measured contours, OCR readings and bounds, stroke and arrowhead evidence, candidate endpoints, containment, and color. The paired proposal names native objects with source-derived identities. All raster coordinates are measured from the top left, with positive x to the right and y down. Rectification has a separate coordinate frame and records the transform and source hash. [Structured image proposal fields](IMAGE-RECONSTRUCTION.md)

The native compiler constructs the initial DiagramEngine document once. It uses ordinary nodes, groups, attachments, labels and styles. On bounded low-resolution inputs, the worker can reinspect a previously measured shaft. Two resampling methods must agree on a directional arrowhead and both original attachments. Confirmed observations stay separate from the original description. An individual native edit adds the connector only when the rendered draft confirms it. The optimizer renders that document through the production SVG renderer, captures the result at the original pixel dimensions, and runs the same reader on the capture. It compares mutually matched outlines and observed relationships in source coordinates. Discrepancies retain typed native identities and supporting pixel evidence where available.

A trial applies a localized edit through the native Update API. The controller gives priority to detector-supported structure, then to outline, glyph and material agreement. A trial that adds a discrepancy in observed geometry or connectivity can be rejected even when its pixel error improves. The controller keeps the best admitted native candidate and logs the action, scores, decision, time and stop reason. The normal controller is deterministic. The trajectory can be used to evaluate alternative action ranking offline.

## Inspect or reproduce a job

```text
python -m diagramengine.vision optimize source.png result.json --progress progress.ndjson --evidence evidence --max-trials 6 --max-seconds 20
```

Choose new output paths. `result.json` contains the best native document, generated Python source and bounded findings. The optional evidence directory contains the exact source bytes, the original compiler description and proposal, initial and final native JSON, the actual first and best PNG when available, and the scored trajectory. A separate reinspection file records any confirmed low-resolution arrows. The optional progress file streams stage messages and native candidates as NDJSON. A path supplied with `--cancel-file` can stop a running job cooperatively. Studio manages these working files in a temporary directory.

The refinement budget is checked between expensive operations. It bounds trials and can skip repeated feedback on larger input. Recognition may still be incomplete. Neither matching evidence nor a low pixel error measures objects the reader missed in the original image. Confirm labels and relationships against the reference before publishing. Unconfirmed strokes stay in the evidence for review.

The [image-only verification runner](../tools/verify_incremental_reconstruction.py) accepts a frozen JSON array of cases. Each case supplies `name`, `image` and `scope`. Optionally supply known `labels`, `relationships` as triples of source label, target label and direction, and `anchors` mapping surveyed objects to top-left image pixels. The runner keeps the original, initial and final evidence for each case and retains refusals. Code import results belong in a separate evaluation.
