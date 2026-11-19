# Rectified raster and unquantified image-evidence qualification

A controlled raster witness places four known rectangular boxes, two directed
arrows, and one headless shaft on a planar board. It renders a known
projective mapping into an 850 × 430 JPEG. The declared working board is
660 × 315. Coordinates and expected relationships are specified independently
of the detector output.

| Read path | Detected regions | Exact directed relationships | Uncertainty |
| --- | ---: | ---: | --- |
| Original JPEG, direct raster reader | Refused | — | Unsupported raw framing |
| Same JPEG with four declared board corners | 4/4 | 2/2 | One headless shaft withheld |

The working geometry is rectified before candidate review. The report binds
the original JPEG bytes by SHA-256 and separately fingerprints the working
RGB pixels. The candidate and original JPEG stay byte-for-byte intact.
Faithful and redesigned previews preserve both supported relationships.
Both documents saved and reopened exactly. The installed Python image suite
passed 15 tests and 17 subtests.

With the qualified EpistemicIntelligence Python owner, the one headless
shaft became one sealed episode. It retained five unresolved alternatives
with null priors and posteriors, the original image revision, and the actual
stroke observation and corners. The owner restore check retained the episode
fingerprint. Neither native preview added a relationship for that stroke.
Missing or unsupported owner installations retain the raster workflow with an
explicit projection status.

The owner implementation is `7efdfcf5e683922a415e7d3f603307b21b6757b8`
with tree `b99db3e4100964dc3e79106d1cbb0230e0444fed`. Its installed Python
distribution still identifies itself as 0.1.0, so use the commit and wheel
receipt to identify the verified contract.

General freehand recognition, physical-board illumination and occlusion,
curved or crossing connectors, and automatic corner detection remain open.
The witness is a controlled perspective rendering and does not qualify
those image families.

Reproduce using the [rectification tests](../../tests/test_image_rectification.py),
[owner projection tests](../../tests/test_image_epistemic.py), and
[image review guide](../IMAGE-RECONSTRUCTION.md#rectify-a-skewed-board).

## Frame suggestions and explicit confirmation

The optional `vision frame` step proposes corners for a single, fully
visible light quadrilateral. It checks contrast, closure, orientation,
coverage and the transition across each side at a bounded sample size.
It uses the original source pixels for its output and makes no statistical
confidence claim. Explicit confirmation is a separate command, and the
same report cannot be applied to altered encoded source bytes.

| Witness | Frame result | Diagram evidence |
| --- | --- | --- |
| Three further controlled JPEG tilts | Proposed all three, each corner within 5 source pixels on both axes | Geometry witnesses only |
| Clipped frame, adjoining bright regions and triangle | Abstained on all three | No frame to apply |
| Controlled four-box JPEG with suggested corners and guessed 652 ? 303 working size | Proposed within 3 source pixels on each axis | Two boxes and one directed relationship in the tested reader |
| Same four-box JPEG with the same corners and declared 660 ? 315 working size | Explicitly confirmed with working-size adjustment | Four boxes and both directed relationships in Faithful and Redesign. The headless stroke stayed withheld. |
| Real photograph of a tilted sheet by Nislive | Abstained on insufficient contrast | The sheet is blank. This witness assesses the frame detector. |
| Supplied Enterprise AI Platform raster | Abstained on insufficient contrast | The reference stays available through the authored reconstruction workflow. |

This is a qualified local CLI workflow. The frame suggestion cannot establish
correct OCR or topology. The controlled JPEG demonstrates why caller-chosen
working dimensions and review are useful. The physical sheet witness keeps
low-contrast photography open. An attempted public-domain whiteboard
download returned HTTP 429, so no whiteboard photo reconstruction was run.
[Photographed sheet, pinned original](https://github.com/Nislive/document-scanner/blob/87b939c25efcb18efb6fa2ebb06046a85cce2c96/input-1.jpeg)
