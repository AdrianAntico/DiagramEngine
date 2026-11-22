# Incremental image reconstruction

In Diagram Studio, paste a copied image, drop a PNG, JPEG or WebP file into the Image workspace, or use **Add files**. Choose **Convert image**. The first native draft is editable while refinement runs locally. Studio carries your changes and draft history forward when they can be replayed over the updated diagram. If an automatic update conflicts, Studio keeps your edited draft. **Stop and edit draft** keeps the best available draft. **Use this diagram** applies it as one undoable project edit. The original reference stays with the project. Open **Review findings** when you want to examine a connection, shape, or label.

The standard workflow uses the installed raster reader and native renderer. It runs offline with Pillow, NumPy, and a local OCR installation where available. Pixel feedback uses Playwright with an installed Chrome or Edge browser on Windows or a configured Playwright Chromium runtime. With no compatible browser, Studio can still offer its initial editable interpretation. No hosted model, API key or separate agent is needed.

## Source, draft, and evidence

The reader takes one immutable source image and produces a JSON description with measured contours, OCR readings and bounds, stroke and arrowhead evidence, candidate endpoints, containment, and color. The paired proposal names native objects with source-derived identities. All raster coordinates are measured from the top left, with positive x to the right and y down. Rectification has a separate coordinate frame and records the transform and source hash. [Structured image proposal fields](IMAGE-RECONSTRUCTION.md)

The native compiler constructs the initial DiagramEngine document once. It uses ordinary nodes, groups, attachments, labels and styles. The worker can reinspect a measured thin shaft across a small image or up to three isolated crops in a larger image. The crops retain source coordinates and exclude partially visible third shapes. Two resampling methods must agree on a directional arrowhead and both original attachments. Confirmed observations stay separate from the original description. An individual native edit adds the connector only when the rendered draft confirms it. The optimizer renders that document through the production SVG renderer and re-observes the screenshot at the original pixel dimensions. Repeat render bytes skip perception. Comparison uses mutually matched outlines, text and relationships, with regional pixel and contour error where the correction has a bounded source footprint.

A trial changes only the native records it identifies. The controller prioritizes corroborated relationship recovery, then route, outline, glyph and material agreement. It can smooth measured curved connectors through their existing waypoints, reposition OCR-matched connector captions, or correct an unconnected group frame while retaining its children's world positions. The renderer must corroborate the proposed improvement. An earlier matching OCR read may be carried forward if the node keeps its bounds and its full interior pixels are identical. This lets a connector-only correction survive changes in full-frame OCR while preserving the text check on any edited interior. A trial can be rejected even when whole-image pixel error improves. Rejected trials preserve the best native document and its render. The controller retains issue identities, proposed edits, outcomes and timing for offline evaluation.

## Structural corrections

Independent source measurements can challenge the initial interpretation. Four supported rails can recover a missing enclosure and its nested children. Separate closed rims and a gutter matching the surrounding image can split a fused rectangle or remove a redundant spanning outline. Two local OCR readings that agree with the full-image reading can recover a prominent page heading. Each hypothesis retains its source bounds and observations separately from the first draft.

An enclosure edit keeps the existing children at their exact world positions and preserves their IDs and connectors. A supported split keeps the original ID on the first part and records their shared source region. Automatic splitting and retirement abstain when a changed region owns text, has a connector contact, or could be a real enclosure. Candidates must produce independently detectable objects or visible rails in the native render. A removal also requires byte-identical pixels outside the padded correction region.

Crossing routes with two separable colors can keep both original attachments through multiple crossings. A touching single-color crossing may remain ambiguous. Where four endpoints and two straight-through paths are visible, the evidence describes those paths as one alternative and records the uncertainty. It leaves the native relationships for review.

## Inspect or reproduce a job

```text
python -m diagramengine.vision optimize source.png result.json --progress progress.ndjson --evidence evidence --max-trials 6 --max-seconds 20
```

Choose new output paths. `result.json` contains the best native document, generated Python source and bounded findings. The optional evidence directory contains the exact source bytes, retained source scene, compiler description and proposal, native diagrams and production-rendered PNGs for the initial, accepted and final candidates, and a scored trajectory. `issue-history.json` retains unresolved and resolved discrepancies. A separate reinspection file records confirmed low-resolution arrows. The optional progress file streams stage messages and native candidates as NDJSON. A path supplied with `--cancel-file` can stop a running job cooperatively. Studio uses temporary working files and keeps its normal draft and apply workflow.

The refinement budget is checked between expensive operations. It bounds trials and can skip repeated feedback on larger input. Recognition may still be incomplete. Neither matching evidence nor a low pixel error measures objects the reader missed in the original image. Confirm labels and relationships against the reference before publishing. Unconfirmed strokes stay in the evidence for review.

The [image-only verification runner](../tools/verify_incremental_reconstruction.py) accepts a frozen JSON array of cases. Each case supplies `name`, `image` and `scope`. Optionally supply known `labels`, `relationships` as triples of source label, target label and direction, and `anchors` mapping surveyed objects to top-left image pixels. The runner keeps the original, initial and final evidence for each case and retains refusals. Code import results belong in a separate evaluation.

[Structural reconstruction qualification](qualification/STRUCTURAL-RECONSTRUCTION.md) records the new operations and their measured results. [Earlier advanced reconstruction qualification](qualification/ADVANCED-RECONSTRUCTION.md) preserves the previous baseline and its independent results.
