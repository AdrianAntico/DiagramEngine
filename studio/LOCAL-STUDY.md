# Trace a shared image in Studio

This optional Windows client uses Studio's live editing interface. It draws editable color contours, not a diagram of inferred relationships. A server or a dial can span many paths. Lettering becomes outlines. Use the original as a reference for any labels you need to retype.

Use a Python 3.12 environment with Edge installed. Run these commands from the repository root. Both models must already be installed locally and visible in `ollama list`.

```powershell
python -m pip install numpy opencv-python playwright
python studio/verify-local-study.py
ollama list
```

1. Open a new blank 2D project. Choose **File → Import reference** and select one image.
2. Choose **Live agent**, check **Share the selected image with the agent**, then **Allow live edits**. Select **Copy session path**. Keep this path private.
3. In PowerShell, run the following using a new output folder.

```powershell
python studio/local_study.py (Get-Clipboard) "$HOME/Documents/Study-01"
```

4. When the client finishes, stop the live session and save the project. Open the output folder to compare `base.png` and `refined.png`. The paired SVGs contain no source raster. The project retains the imported reference separately.

The client calls local Ollama at 127.0.0.1. LLaVA describes the scene and Qwen 2.5 Coder 14B prioritizes three of nine regions. The description can be inaccurate. Only region priorities affect drawing. The client quantizes the image at 480 pixels on its longest side and traces color boundaries. It compares Studio's SVG render against the resized original and overlays corrections on high-error regions. Lower mean absolute RGB error in scores.json means closer color, not more accurate labels.

Use a trusted folder. The client saves the local model responses in plan.json and reuses the plan for identical input bytes. Errors stop the client. Edits are committed in batches, so a stop can leave a partial drawing. Inspect it before starting again on a blank canvas. No automatic project save or overwrite occurs.
