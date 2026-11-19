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
