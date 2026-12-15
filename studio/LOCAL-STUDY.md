# Trace a shared image in Studio

## Desktop

Start the Windows app using [the checkout launcher](README.md#start-from-a-windows-checkout) or the full portable build with Edge installed. From a new blank project, choose **File → Import reference**, return to **Diagram**, then choose **Live agent → Share the selected image with the agent → Allow live edits**. Click **Reconstruct image** in the footer. Select a mode, choose a parent folder for the results and keep the canvas idle until **Drawing ready** appears. Select **Stop** and save the project. A stop during tracing can leave partial edits.

Standard is offline. Local AI requires both models below. Cloud AI uses the endpoint, model, estimated price and one-time key you enter in the dialog. The key goes to the client through a process pipe. The provider sees the entire shared image after confirmation. Only simulated cloud responses have been tested. The standalone Assistant is separate.

## Movable parts

In Standard mode, check **Detect movable groups, text and connectors** or add `--parts` to the command below. Use images up to 2048 pixels on the longest side. Open the results folder's `index.html` to find group IDs, text and proposed connections. Select a group by ID in Studio to move it as one object. Individual paths inside it remain editable. Select a word node to change its label. Move a connected junction to see the line follow it.

This experimental pass uses edges, geometric repetition and Windows font outlines. It looks for boxed panels, projected blocks, discs and bright junctions. Recognized text inside a panel moves with it. Check capitalization and spelling. A stroke can be decoration. On sparse diagrams Studio follows contrasting strokes between panels. It uses widened ends to propose arrow direction and splits a branch into individual connections. Move a panel to move its attached endpoints. Studio rebuilds curves and elbow routes from the moving ports. Bends can differ from the image. Caption text traced as artwork stays behind when the line moves. Check direction, crossings, interrupted lines and decorative strokes before using the result.

The Windows portable build reads small English labels in connected panels locally with Windows OCR. For a checkout, install the winrt packages listed in `studio/standalone-requirements.txt` and enable English OCR in Windows Language options. Without the bindings the basic outline matcher still runs. Two scales must agree on text and position. Check identifiers carefully, especially lowercase L and uppercase I. A label inside a panel is a separate editable child. Lines of a multi-line label may be separate children.

Orthogonal branches that leave the same measured port share a stem while their targets face it and stay ahead. Moving a child recomputes the split from the nearest child. Edit a branch individually by setting its own waypoints. Curves and manually routed branches keep their own geometry. The split is calculated, so it has no separate handle.

Studio estimates the hidden background from the surrounding colors and aligned strokes. It cannot know what the original object covered. Moving a group may reveal a residual shadow, blur or a broken line. Use ordinary Standard mode when preserving the illustration matters more.

### Local object recognition

Choose **Local object recognition · Ollama** or run the command below with `--mode vision`. Start Ollama with `llava:latest` installed locally. This option keeps the CPU groups and examines additional component crops, up to 48 lettering crops and short horizontal strokes. It uses only the loopback Ollama service. The results folder contains local crops and responses under `cache/`. Treat them as private. Use a new output folder after changing models.

Find an ID in the results index, click the diagram canvas, press Ctrl+F and select the exact group ID. A result ending in `-ink-0` is just one of its paths. Select a word node to edit a label. Check the original spelling even when a label looks plausible. A connection is a proposed undirected line, never evidence of process flow. Straight links can miss the original stroke because Studio uses default ports. Compare the saved render with the original before accepting changes.

## Command line

This optional Windows client uses Studio's live editing interface. By default it draws editable color contours. A server or a dial can span many paths. Lettering becomes outlines. Use the original as a reference for any labels you need to retype.

Use a Python 3.12 environment with Edge installed. Run these commands from the repository root. Standard mode uses the CPU with no model server or account.

```powershell
python -m pip install numpy opencv-python playwright pillow
python studio/verify-local-study.py
python studio/verify-study-modes.py
```

1. Open a new blank 2D project. Choose **File → Import reference** and select one image.
2. Choose **Live agent**, check **Share the selected image with the agent**, then **Allow live edits**. Select **Copy session path**. Keep this path private.
3. In PowerShell, run the following using a new output folder.

```powershell
python studio/local_study.py (Get-Clipboard) "$HOME/Documents/Study-01"
```

4. When the client finishes, stop the live session and save the project. Open the output folder to compare `base.png` and `refined.png`. The paired SVGs contain no source raster. The project retains the imported reference separately.

Open `index.html` to select one of nine regions and find the path IDs it contains. Standard mode gives more colors to the three regions with the most edge detail. The client traces at 480 pixels on the longest side, compares Studio's SVG render to the resized input and corrects high-error regions. Lower mean absolute RGB error in scores.json means closer color, not more accurate labels.

## Optional region suggestions

Append one of these options to the command. This changes the external client only. The in-app Assistant remains separate.

- `--mode ollama` requires local `llava:latest` and `qwen2.5-coder:14b` at 127.0.0.1. The models suggest names and prioritize three regions. This may use a GPU.
- `--mode cloud --profile provider.json` uses one HTTPS multimodal chat completions request. Only simulated responses have been tested. Use an endpoint you trust. The example below is intentionally non-routable. Substitute your provider URL, model and own estimated charge. This estimate is not a spending cap.
- Add `--labels-only` to either AI mode to keep standard geometry while adding unverified region names. AI captions can be misleading.

```json
{"endpoint":"https://provider.invalid/v1/chat/completions","model":"your-vision-model","estimated_usd":0.01}
```

Cloud mode asks for consent for this image, then reads the key at a hidden terminal prompt. Never put a key in the profile or command line. The provider receives the full file including metadata. Cancel if the image is confidential. The client does not retry cloud calls or silently change modes.

Use a trusted folder. The client saves the local model responses in plan.json and reuses the plan for identical input bytes. Errors stop the client. Edits are committed in batches, so a stop can leave a partial drawing. Inspect it before starting again on a blank canvas. No automatic project save or overwrite occurs.
