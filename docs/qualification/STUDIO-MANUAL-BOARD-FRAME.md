# Correct board frames in Studio

The [Studio reference workflow](../../studio/README.md#reconstruct-from-a-reference) supports both a suggested board outline and four caller-supplied source-pixel corners. When automatic framing abstains, the editor still offers its numeric fields. The user can also click the original image to place a chosen corner. The click mapping excludes letterbox margins and uses the encoded pixel orientation. A reviewed frame generates a draft. Applying it remains a separate undoable project action.

Studio binds the reviewed frame to the current project revision and exact selected image. A changed outline uses the same `--rectification` operation as the CLI. An unchanged outline keeps the original `--confirm-frame` path and its suggested-size provenance. The existing rectifier validates ordered convex corners and bounded working dimensions.

## Verification

A [generated perspective fixture](../../tools/prepare_manual_board_witness.py) uses a known landscape board in a JPEG with EXIF orientation 6. An automatic frame abstains because the light field reaches the image margin. The hidden Electron check uses the original encoded orientation despite the image decoder's rotated natural dimensions. It rejects a click in the letterbox and reads a placed corner within one displayed pixel. Numeric input reproduces the exact CLI draft, including four exact labels, two directed attachments and the rectified-pixel hash. A headless segment stays unresolved.

The [Studio verifier](../../studio/verify-manual-board-frame.cjs) checks invalid convex order, excess working area, stale project revision, explicit Apply and exact saved reopen in a fresh Studio process. The saved project retains the original JPEG bytes. A separate image with a supported frame suggestion verifies the original suggested-size receipt after the user changes only the working dimensions.

Run the fixture builder and the CLI through an installed DiagramEngine package. Provide the verifier with the built Studio directory, Electron executable, evidence directory, and the indicated fixture paths. Use an existing well-bounded board image for the automatic-frame control and generate its report with `python -m diagramengine.vision frame`.

```powershell
python tools/prepare_manual_board_witness.py OUTPUT_DIRECTORY
python -m diagramengine.vision preview OUTPUT_DIRECTORY/reserve-monitoring-oblique.jpg CLI_PREVIEW.json --provider raster --rectification OUTPUT_DIRECTORY/expected-frame.json
node studio/verify-manual-board-frame.cjs ELECTRON STUDIO EVIDENCE OUTPUT_DIRECTORY/reserve-monitoring-oblique.jpg OUTPUT_DIRECTORY/expected-frame.json CLI_PREVIEW.json SUGGESTED_IMAGE SUGGESTED_REPORT.json
```

The fixture is a controlled projective render. The manual controls improve frame recovery for supported rasters. Topology interpretation remains subject to the offline reader's geometry and text limits.
