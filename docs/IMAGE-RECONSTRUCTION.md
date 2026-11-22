# Image reconstruction

Diagram Studio separates image interpretation, validated reconstruction and editing. The offline flowchart reader, a local Ollama vision model, and a structured proposal file all use the same conversion to native nodes, groups, ports and edges.

Studio can paste a reference and refine an editable draft locally with image feedback. The [incremental workflow](INCREMENTAL-RECONSTRUCTION.md) describes the progress, cancellation, evidence and CLI contract.

## Interpret and preview from the command line

Install DiagramEngine with its optional `reconstruction` dependencies for the offline reader. Local model requests also need the installed [AWGenAI service](architecture/AW-DUAL-HOST.md) and Ollama. Arrange requires a compatible Node runtime.

```powershell
python -m diagramengine.vision schema
python -m diagramengine.vision models --vision
python -m diagramengine.vision preview flowchart.png preview.json --provider raster
python -m diagramengine.vision preview flowchart.png model-preview.json --provider ollama --model llava:latest
python -m diagramengine.vision preview proposal.json imported-preview.json --provider proposal
python -m diagramengine.vision review flowchart.png proposal.json evidence-review.json
python -m diagramengine.vision optimize flowchart.png assisted.json --ai-model llava:latest --ai-critique --max-seconds 60
```

Choose a new output file. The output contains `faithful` and, when layout is available, `redesign`. Each contains a validated native `diagram` and matching generated Python `source`. Use `diagramengine.Save(result["faithful"]["diagram"], "editable.json")` for an individual native file. In Studio, **Generate preview** displays both modes and **Apply preview** applies the selected mode. Changing the project during interpretation requires a fresh preview. The preview itself does not apply edits.

## What the interpreters can read

- **Offline raster** reads closed rectangles, moderately rounded rectangles, axis-aligned ovals, and symmetric diamonds in light screenshots and consistent dark fields. It reads visible containment and horizontal, vertical, or bent orthogonal paths with discernible arrowheads. Oval and diamond attachments use continuous straight strokes at cardinal points. Closed hollow arrowheads use a separate outline check. It can separate some perpendicular crossings using consistent stroke colors. Faint outlines qualify as groups when they enclose at least two independently detected boxes. The PNG, JPEG or WebP decoder bounds image size. Windows OCR uses the installed languages and supplies editable text with review notes. A path without reliable direction evidence is withheld from the proposal. When OCR is unavailable, the box remains editable with a note for its missing label.
- **Local AI-assisted conversion** uses the same editable draft and incremental repair loop as offline conversion. AWGenAI sends the image to the user's chosen local vision model on request. Advice can change which evidence-supported repair the optimizer tests first. The optimizer renders and checks the repair before accepting it. Unsupported advice, model failures and oversized images leave deterministic conversion available. The CLI also retains an explicit `preview --provider ollama` operation for auditing a model's standalone native proposal separately from the incremental workflow.
- **Structured proposal** accepts the same shape from a different interpreter. Export the schema using `python -m diagramengine.vision schema`. A proposal contains `title`, `nodes`, and `connections`. Optional fields include visible enclosure, colors, anchor sides and offsets, route bends and uncertainty notes. Use absolute image coordinates and explicit typed endpoints. Images, executable content and arbitrary metadata are outside this interchange.


### Reconstruct declared technical symbols and attachments

A structured proposal can supply a native technical card with `content` (`kind`, `details`, `footer`, and `stereotype`), a polygon with 3 to 64 normalized `vertices`, or explicitly named node `ports`. A named port records its `id`, `side`, and `offset`. Add `direction`, `label`, `value_type`, or `max_connections` when the reference declares them. A connection uses either `source_port` or `source_anchor`, and either `target_port` or `target_anchor`. When a declared port occupies the same side and offset as a positional anchor, identify the port by name. Native validation enforces the declared directions, type compatibility, and capacities.

A `roundrect` can also supply a measured corner `radius` in source pixels. Both editable variants carry that radius in the native node style.

Use `caption_uncertainty` when the supplied edge label alone needs review. The observed connection still participates in Redesign. General `uncertainty` remains the field for a note that applies to the relationship as a whole. In Studio, **Review connection** edits the native endpoints, ports, direction, arrowhead, and caption in one undoable action. The original note and its disposition remain in the object's `reconstructionReviewHistory` metadata after the note leaves the review queue.

A structured connection can set `dash` to `solid`, `dashed` or `dotted`. Both drafts retain the native line style. Use `arrow_size` for a measured marker scale and the separate `direction` field to describe a relationship.

Both variants preserve named ports, including unused ports, and retain literal technical text and polygon vertices. Redesign fits technical compartments before arranging the diagram. It can reface ports synthesized from positional anchors when the destination is clear of declared sockets. The [structured technical example](../tests/fixtures/structured-technical-proposal.json) shows a declared transfer between a service and a registry, with a separate observed connection to a custom polygon. Use explicit names and constraints only when the reference supplies them.

Faithful uses observed geometry, native typed identities and specific endpoint anchors when supplied. Redesign uses the native layout on the confirmed relationships, then restores the uncertain connections for review. Routes, styles and spacing may change. After reflow, confirmed connections between separated sibling shapes can move their inferred anchors to facing sides while keeping offsets and endpoint identities. Uncertain, overlapping, cross-container and self-loop attachments retain their inferred anchors. Compare opens both variants as previews. Edit the selected draft to make native changes in isolation, then apply it to replace the working diagram in one undoable action. The source raster stays a project reference.

The raster path was checked on controlled digital references, a Chrome-rasterized native architecture, and [independently published flowcharts](qualification/INDEPENDENT-FLOWCHARTS.md). Flat colored diamonds, ovals and broad horizontal capsules can qualify when their paint matches the same shape profile in both axes and a contrasting background is visible. A measured capsule becomes a native editable polygon sampled along its two curved ends. Straight cardinal connections qualify at those outlines. An oblique route can also qualify between two ovals when its unbroken shaft, filled tapered head and two painted, unambiguous contour contacts are observed. The native diagram uses named ports at the measured angles. Gaps, branches and uncertain crossings stay unresolved. A separate pass can read a single shallow curve between ovals when one smooth bend fits its visible shaft, a filled head establishes direction, and both tangent contacts reach painted contours. The Faithful draft retains the fitted centerline as straight segments with editable waypoints. Compound bends, self-loops and ambiguous marks remain for review. Faithful stores observed bends as native editable waypoints. The bend detector looks for continuous horizontal and vertical strokes below its density bound. It can fill a narrow gap caused by another identifiable stroke at a supported crossing. Use the [native browser reconstruction check](../tools/verify_bent_raster.py) to reproduce the digital benchmark.

Closed drawn boxes can qualify as editable quadrilaterals when four nearly perpendicular sides fit their independently measured horizontal and vertical envelopes. Each corner must approach the observed interior. Open strokes and ambiguous corners stay outside this fit. The receipt contains normalized vertices and two measured envelope overlaps for review. These shapes keep their outline in Faithful and Redesign. Review handwritten OCR and confirm the connections separately. The reader withholds automatic attachments to fitted quadrilaterals. Irregular outlines, perspective distortion, and ambiguous painted paths still require a reviewed proposal or manual editing.

The offline reader can propose a horizontal or vertical dashed connector when at least four whole interior dashes have consistent paint, length and spacing. Both ends must reach unique contours, and at least one end must have an attached filled arrowhead painted in the same color. The stroke receipt's `dash_pattern` records the measured row or column and the half-open painted intervals in analysis pixels. A merged endpoint interval can include arrowhead paint. The native edge uses the editable dashed style and carries a review note for its direction and attachments. Its rendered dash lengths use the native style. Arrowless guides, bridges over an ambiguous crossing, and irregular spacing remain unresolved.

A straight dashed shaft between flat sides can also qualify with one enclosed triangular head. This separate reader checks its closed cavity, repeated dash intervals, matching paint, and two unique painted contacts. The native draft retains the dashed style and uses an editable open arrowhead. The measured hollow triangle stays in the observation receipt for review. [Published UML case and reproduction](qualification/HOLLOW-DASH-RECONSTRUCTION.md)

A curved dashed route can qualify when four or more separately observed fragments have consistent lengths, paint and spacing, each join has mutual geometric support, and the two ends reach unique painted shapes. An independently measured terminal supplies direction. The observation keeps the fitted path, fragment count, median fragment length and gap, and terminal geometry. The draft uses native waypoints and dash styling. It asks for review when a hollow or notched head is represented by the native open arrowhead. Ambiguous joins, crowded terminals, and any substantial missing segment stay unresolved.

A continuous, narrow oblique link that reaches an observed oval and a flat shape can qualify without a terminal mark. It becomes an editable undirected connector. Its observation records `markerless_at_both_contacts`. Only the visible geometry is carried forward. Small rigorously enclosed rectangles and ovals may require a uniform native scale to meet the editor's shape minima. The receipt retains source-pixel coordinates for contact, path, and text measurements. A peripheral oval badge inside a measured leaf frame keeps its bounds and OCR readings in `interior_badges`. These readings remain available for review separately from the editable frame label.

Technical diagrams often draw a record frame with several internal horizontal rules. Uninterrupted side walls and full-width painted rules qualify one outer rectangle. Detached aligned boxes remain separate. Bright chromatic container rails can qualify around at least two independently measured boxes when all four sides agree in hue. Their observations name `chromatic_frame_rails`. Use optional offline OCR to check the measured title strip for newly recovered groups. The page reading stays available as evidence and the draft keeps an unresolved group title blank. These rails establish containment and do not establish any connector. The observation's `horizontal_rules` lists the source-pixel row intervals for the internal dividers. It also keeps compartment evidence for review.

A gray panel can qualify as a group on a light canvas when all four edges show a flat backing and at least two independently measured bright ovals sit inside it. The regions report `outline_preparation: "local_flat_backing"`. The proposal preserves the measured panel and leaf fills. A lone light patch, a panel with an open edge, or an irregular bright shape stays unresolved by this check. Connection acceptance still uses the separate shaft, direction and attachment checks.

A closed ellipse can still qualify when a small inward notch interrupts an otherwise well-supported interior envelope, as where a painted arrow tip reaches into the shape. Both axes must fit the ellipse, and the notch must be short with no added outward tolerance. The observation marks the outline as `local_inward_notch`. Connector recovery still requires its own evidence for painted contacts, a continuous shaft and a direction marker.

For a broad filled arrowhead on a shallow curve, the reader can measure the head's straight taper on its own axis. Its back must meet the visible shaft closely in position and direction. The fitted path must follow continuous paint through the join and reach two unique painted oval contacts. The stroke receipt identifies this fit as `separate_taper_axis` and the editable connection retains a review note. Detached tips, open heads and ambiguous crossings stay unresolved.

When the first local OCR reading misses an enclosed printed label, the reader can enlarge an isolated interior and map the resulting word bounds back to the source pixels. This pass checks unread rectangles, rounded rectangles and ovals whose central lettering and exclusion margins are visible. It leaves existing readings in place and cannot introduce connector captions. Its words have `ocr_preparation: "isolated_region_scale"` in the observation report. Check those labels against the reference before applying the draft.

When the readable oval labels are all decimal numbers, the local Windows OCR can also retry a centered, single connected mark in an unread oval. Two different context words help the OCR read each crop. A reading qualifies only when both agree on the same digit from 2 through 9 and its bounds stay inside the source crop. The proposal preserves the original ink bounds and flags the reading for review as `ocr_preparation: "isolated_digit_context"`. The helper words are used only for OCR and never become diagram text or evidence.

On uniform light digital images, a connected chromatic fill can qualify as an editable convex polygon. The reader
checks the observed inner rim and filled interior separately, so central lettering can interrupt the fill. Each region
records the normalized vertices, measured fill and coverage under the `flat-convex-polygon` outline fit. A draft made
entirely from these outlines can use uniform native scaling to meet the minimum editable shape size. The observation
coordinates still refer to the original source pixels, and the report records the `native_units_per_pixel` factor.
OCR can read an enlarged copy with its word boxes mapped back to the original image. Labels remain reviewable.

In a draft made from these fitted shapes, an independently painted neutral rectangle can also qualify as a
terminal. The reader checks the dark outer rail on all four sides, the lighter space between two rails on at
least three sides, and the flat enclosed fill. The `neutral-double-frame` receipt preserves the measured
interior bounds. The native shape uses the outer outline and a single editable border.

The same contour reader can follow a continuous neutral shaft between two unique painted outline contacts. A
filled taper establishes direction. Small angled heads can qualify if both painted wings extend beyond the
incoming shaft. A separate stronger-contrast read can isolate a dark shaft from an overlapping pale mark.
Both reads require original connected pixels and a visible attachment at each end. Review every proposed
direction and endpoint. Detached tips, open or multiple heads, visible gaps, branches and ambiguous crossings
remain unresolved. The fitted path, named ports and native waypoints retain the measured geometry at the node scale.

On a uniform middle-tone color canvas, the reader measures the backdrop from the four inset margins and uses
relative contrast to find dark closed outlines. It can also recover wide, light-filled block arrows between
rectangular shapes. Each arrow needs a continuous flat shaft, a single tapered head, two observed dark rims,
and unique painted contacts. The observation records the shaft width, taper length and contact distances in
pixels. The native arrow stays editable as a line and triangle. Headless bars, detached tips and branches
inside a shaft stay unresolved.

When the offline preview detects zero connections, Studio prompts you to inspect the reference before applying. Choose **Actual size** to inspect source pixels in a scrollable image pane. Transparent references use a white backdrop in both Studio appearances. Choose **Edit preview**, then use **Add connection** to set the source and target for each relationship you confirm. This is an ordinary native edit with Undo. Apply brings the edited draft into the project and keeps the original reference.

For an unrectified offline preview, open **Confirm a connection on the reference** to pick two measured regions visually or by keyboard. Studio highlights the chosen source and target on the source image, then opens the native connection editor with those typed endpoints. Create the connection only if you can confirm its direction from the image. Cancel leaves the draft intact. An added connection is a human edit with native Undo and does not become an automatically observed arrow.

### Confirm editable record compartments

`ReconstructRaster` includes `record_text.bands` on regions with measured separator rules. Each band gives its interior `bounds`, reading-order `text`, and zero-based `word_indices` into `observations.text`. Only complete word rectangles entirely inside a band contribute to its text. Words overlapping a rule or extending beyond the frame stay in `record_text.unresolved_word_indices`. Empty text means the band received no eligible OCR text.

The reader also prepares individual rows inside measured compartments. Source-pixel crop bounds, alternative readings, and the selected draft reading appear in `record_text.crop_rows`. A regional `draft_text` entry combines selected crops and remaining eligible page readings in source order. The original page text and word indices stay in the receipt. Tiny marks, conflicting local readings, and isolated colored header symbols remain reviewable evidence. Detected symbols are not decoded as text. A faint frame can qualify when its independent side rails and horizontal rules close within the measured corner pixels.

Windows uses the installed OCR languages and tests two grayscale crop sizes. For an additional offline reading, install `diagramengine[reconstruction-ocr]` where a Tesseract binding is available, provide the language data locally, and set `DIAGRAMENGINE_TESSDATA` to its absolute directory. `DIAGRAMENGINE_TESSLANG` defaults to `eng`. The reader does not download OCR data. High-scoring Tesseract rows and lower-scoring rows with a corroborating Windows reading can enter the editable draft. All rows require review for spelling and exact punctuation. Faithful sizes recovered labels to the measured frame and can still need manual adjustment when a frame is especially narrow. Redesign offers more room for readable labels. Record crop recovery works within detected record frames and keeps semantic interpretation available for review. The optional Tesseract path can also review a single tight title row in a compact, measured rectangle. Its source-pixel bounds and alternative readings appear in `compact_title_rows`.


The initial reconstruction keeps the outer geometry with an editable plain label. When you confirm which native kind and literal text the reference depicts, change that node with the existing typed content controls. This example reads the public [Graphviz UML Class diagram demo by Costa Shulyupin](https://graphviz.org/Gallery/directed/UML_Class_diagram.html). Save its original PNG as `UML_Class_diagram.png`.

```python
from diagramengine import NodeContentParams, ReconstructRaster, Save, Update

result = ReconstructRaster("UML_Class_diagram.png")
region = next(row for row in result["observations"]["regions"]
              if row["bounds"] == [111, 189, 59, 74])
for band in region["record_text"]["bands"]:
    print(band["bounds"], repr(band["text"]))

# Confirm the native kind and literal spelling against the reference.
diagram = Update(result["document"], target=region["id"], label="I/O class",
                 NodeContentParams=NodeContentParams(
                     kind="uml-class", details="+ property\n...", footer="+ method\n..."))
Save(diagram, "reviewed-uml.diagram.json")
```

Use `NodeContentParams` in R or the visual inspector to edit the saved compartments. The edit keeps the measured outer bounds and the existing relationship set. Native text layout decides the new divider positions. The 74 px frame cannot display the full example with ordinary compartment spacing. For an exact-size technical record, try explicitly authoring Arial text with its intended font size and check the [compact fit requirements](TECHNICAL-DIAGRAMMING.md#technical-content). For larger text, preserve the measured version and use `FitLabels` or supply larger geometry in a separate publication draft. Inspect the actual render and nearby objects before export. PowerPoint refuses compartments that exceed their frame. A frame with more than two dividers remains fully inspectable as source evidence even when it cannot map to the three native text fields.

## Read a photo with uneven lighting

For dark ink photographed on light paper or a whiteboard, select **Normalize uneven lighting on paper or a whiteboard** under **Reconstruct from image** in Studio. Use **Generate preview**, inspect the outlines, and fix unresolved labels or relationships in **Edit preview** before applying.

```powershell
python -m diagramengine.vision preview board.jpg previews.json --provider raster --normalize-lighting
python -m diagramengine.vision review board.jpg candidate.json reviewed.json --normalize-lighting
```

Python uses `ReconstructRaster("board.jpg", normalize_lighting=True)`, and the workspace CLI accepts `reconstruct-raster --normalize-lighting`. This option estimates a local light field for dark ink. It keeps source pixel positions and can be combined with a confirmed board frame to work in rectified pixels. The observation report and native preview record the original encoded image hash and normalized RGB hash. Original reference bytes stay intact.

Small breaks can qualify for a fitted editable quadrilateral after each fitted side is compared with nearby ink from the unclosed image. These regions name the preparation in their observation and carry a note for review. Connector evidence still comes from unclosed ink. Complex freehand shapes, curved arrows, and handwritten text can remain unresolved. The review reports candidate labels that received no local OCR reading separately from position matches. Use the regular reader for digital diagrams and light ink on dark backgrounds.

## Rectify a skewed board

In Studio's **Compare** view, use **Correct a skewed board ? Suggest board corners** on the selected raster. Review the outline over the original image and enter known working dimensions when available. **Confirm frame and preview** renders editable variants. **Apply preview** adopts a reviewed variant. The source image stays with the project. The native diagram and its generated Python preserve the source hash and actual working geometry.

Ask the local reader to suggest a frame for a light, roughly upright,
fully visible board on a contrasting background.

```powershell
python -m diagramengine.vision frame board.jpg frame-review.json
python -m diagramengine.vision preview board.jpg previews.json --provider raster --confirm-frame frame-review.json
```

Inspect the proposed corners against the original image before using
`--confirm-frame`. `frame` only writes a report. The proposed corners are
in source pixels and the report binds the encoded source SHA256.
An abstention records the failed check and leaves the candidate empty.
Confirmation refuses an abstention or a report for different source bytes.
It keeps the original report alongside the actual working coordinates and
rectified pixel hash in the preview.

The suggested working dimensions estimate the board's proportions from
the four visible sides. When the actual dimensions are known, add
`--frame-size WIDTH HEIGHT` to the confirmed preview or review. Check
boxes and connectors in the resulting preview. A usable boundary still
requires a raster the reader can interpret.

For a planar board seen at an angle, supply four source-pixel corners in the
order top left, top right, bottom right, bottom left. Choose the working
width and height based on the board proportions. Use this JSON shape:

```json
{"corners": [[75,42], [765,93], [710,358], [98,365]], "width": 660, "height": 315}
```

```powershell
python -m diagramengine.vision preview board.jpg previews.json --provider raster --rectification corners.json
python -m diagramengine.vision review board.jpg candidate.json reviewed.json --rectification corners.json
```

The local perspective transform prepares the same bounded raster detector.
Region, text, stroke and native preview coordinates are in rectified pixels.
Supply a candidate expressed in that same space when reviewing it. The
report retains the original encoded-image hash and dimensions, caller-supplied
corners, working dimensions, and a hash of the rectified RGB pixels. The
original file and candidate stay intact. The tested workload used a
controlled projective JPEG with rectangular boxes and straight routes.
[Rectified image qualification](qualification/RECTIFIED-IMAGE-EVIDENCE.md)

## Inspect the retained source scene

`ReconstructRaster` returns a `source_scene` alongside `document` and `observations`. The scene binds the original image SHA256 to its decoded dimensions. Its `coordinate_frame` gives the width, height, and scale of the source or rectified pixel frame. Coordinates start at the top left, with x increasing to the right and y increasing downward. When used, `rectification` records the four source-image corners and the working RGB hash.

| Scene field | What it records |
| --- | --- |
| `observations.regions` | Stable region IDs, measured bounds, visible colors, containment candidates, and outline evidence such as vertices, rules, and interior marks. |
| `observations.text` | OCR reading IDs, literal text, bounds, and the region that contains each reading. A provider score is kept when available. Windows OCR word records use `null` for confidence. |
| `observations.strokes` | Stable stroke IDs, measured color and width, path samples where available, endpoint and arrowhead candidates, and method-specific evidence. |
| `objects` | The compiler's proposed shape, parent, label, and display style, linked to its measured region and OCR readings. Classification and containment can need review. |
| `relationships` | The compiler's endpoint and direction hypotheses, linked to the supporting stroke and proposed native connection. Unresolved strokes use `null` for source, target, and direction. A proposal without a supporting stroke is marked `unwitnessed`. |
| `refinements` | Local updates to the interpretation, with references to the original observation and new witnesses. Initial observations and hypotheses remain available. |

The identities link scene records to a draft within the same source frame. Different image bytes or a different rectification define a new frame. `supported` describes a hypothesis backed by an observed stroke. It carries no guarantee about what the original author meant.

The incremental optimizer can append directional evidence for an unresolved stroke once both local resampling passes agree. The refinement identifies the original stroke and gives each witness's scale. Applying a connection still requires a validated native edit and rendered feedback, so an added witness may coexist with an unresolved native draft.

## Review a candidate against local image evidence

Use `vision review` to compare a candidate JSON proposal against an image in the supported offline raster scope. The report includes the supplied candidate, its independent native validation result, and a separate raster-grounded proposal and preview. The candidate file stays intact. The command runs locally with the optional reconstruction dependencies.

In Studio, enable **Check against reference** when importing a structured proposal to see a summary of matches and findings. **Locate** selects an affected object in the editable draft. The check refers to the imported proposal's coordinates and the selected image bytes. Later draft edits leave that checked evidence attached to the original proposal. Use the equivalent preview flag from the command line.

```powershell
python -m diagramengine.vision preview candidate.json preview.json --provider proposal --review-image reference.png
```

- `observations.reference` identifies the exact raster bytes by SHA256 and records the decoded dimensions and format.
- `observations.regions` contains detected closed outlines and their containing regions. Oval observations include `shape: "ellipse"`. `observations.text` contains local OCR word rectangles and the containing region when one was found. Labels derived from OCR retain review notes.
- `observations.strokes` identifies supported straight shafts and orthogonal paths between detected outlines, with endpoint positions and arrowhead observations. Orthogonal observations include the sampled `path` in working pixel coordinates. Headless strokes retain their observations and produce no connection in the grounded proposal. A `tip_contact` observation marks one weakly painted endpoint pixel between a continuously painted, tapered head and a unique receiving outline. Its color must agree with the shaft blended over the local backing. The proposal flags that connection for review. A genuinely clear gap stays unresolved. A wide painted arrowhead can qualify on an unbroken straight shaft when its two filled wings form one symmetric taper and the probe also sees the return to the narrow shaft. The head exemption does not accept ink crossing the shaft outside that taper.
- `findings` names candidate fields using JSON Pointer paths and includes references to the detected region or stroke. Nodes match only on a unique bounding-box overlap of at least 0.5 intersection over union. A matched position can still have a different outline. The review reports that when a closed oval was observed and the candidate uses another shape. Reused regions, uncertain endpoints and reused strokes stay ambiguous. A missing stroke observation leaves the relationship unresolved.
- `grounded_proposal` is a separate interpretation built from local raster evidence. It uses geometry-derived IDs. `grounded_preview` contains the corresponding native versions and generated source. To open it in Studio, save the `grounded_proposal` object separately and use **Import structured proposal**.

Review the evidence and adjust a copy of the candidate before rerunning the check. A relationship match covers the observed endpoint pair and direction. OCR and supported stroke evidence help reject incorrect interpretations within the raster reader's scope. Complex or unobserved routes remain unresolved, and the matcher assigns no numeric confidence.

For an explicitly supplied technical card with two observed dividers, the check compares the header, details, and footer with their respective OCR bands. It reports text differences, supplied text with no eligible reading, and unresolved word rectangles separately from the region match. The findings concern local OCR. Confirm spelling, semantics and connections using the reference before applying edits.

The raster reader can separate two consistently colored paths at one perpendicular crossing when both paths have visible arrowheads and attach to four distinct observed boxes. It may bridge the short gap where one stroke covers the other. The stroke receipt includes the sampled paths and a shared `color_crossing` coordinate, and each proposed connection carries a review note. Monochrome crossings, visible junction marks and ambiguous routes remain unresolved. The [native and Graphviz browser verification](../tools/verify_raster_crossings.py) exercises both bent and straight cases using an [authored DOT reference](../tests/fixtures/graphviz-network-crossing.dot).

Continuous open-headed technical connectors can qualify when the shaft has a single narrow centerline, both contours have unique painted contacts, and at least one end attaches to a flat rectangular face. The reader measures the terminal shape along its local tangent and stores the observed route in `observations.strokes[].path`. The `arrowhead_geometry` receipt records the terminal shape and measured lengths in raster pixels. Faithful uses editable waypoints and native ports. Hollow triangular outlines and notched heads use an editable open head with a review note for the approximation. A marker does not establish a UML relationship kind. A compact straight connector can also qualify when nearby paint joins its hollow head. The reader requires two unique painted contacts, a sealed taper with a transverse base, and a continuously painted narrow shaft beyond the adjacent marks. The stroke reports `sealed_cavity_and_narrow_shaft` under `head_preparation`. Nearby text remains separate from the connector caption. Aggregation diamonds, discontinuous curves, and ambiguous terminal marks remain for review.

The raster reader can recover a centered, single-line caption that hides part of a horizontal connector on a light background. The caption must have a visibly bounded plate and recognizable text. Both visible shaft segments must match in position, width, and color and attach to distinct observed boxes, with at least one visible arrowhead. The stroke receipt records the caption text, plate bounds, and obscured horizontal interval. The proposed edge includes an editable caption and a review note for the text and obscured segment. Blank gaps, floating text, and mismatched segments remain unresolved. The [caption reconstruction check](../tools/verify_raster_caption_routes.py) uses a rendered native diagram and system OCR.

A `hollow_head` observation records a sealed tapered interior, an uninterrupted shaft, and a unique receiving outline. The editable connector uses the native triangle marker. On paired branches from the same diamond, two uniquely aligned OCR words can be carried as literal **Yes** and **No** captions. The `branch_label` receipt preserves each observed text rectangle, and the draft flags both captions for review. The captions are display text.

With the qualified private EpistemicIntelligence installation, add
`--epistemic-as-of 2026-01-20T17:00:00Z` to `vision review` to project
observed straight shafts without arrowheads into sealed episodes. The
timestamp declares the evidence cut and availability for this review.
An episode records the exact image revision and retains possible directions
and non-directional explanations with explicit null priors and posteriors.
The independently grounded DiagramEngine proposal and previews stay the same.
The report names an unavailable owner or unsupported unquantified contract
when the projection cannot run.
