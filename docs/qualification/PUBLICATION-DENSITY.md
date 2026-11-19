# Technical card arrangement and page economy

The literal [SPDX 2.3 release schema](https://github.com/spdx/spdx-spec/blob/aadf3b0b8dbbabdb4d880b0fc714255fea436ff7/schemas/spdx-schema.json) supplies two publication cases. The first-level case contains 10 editable record cards and nine declared object-field relationships. The recursive case contains 22 cards and 21 relationships. Each original diagram has one authored group. The fixture displays property names and declared types and records their source paths. Relationship direction identifies which record owns the field.

The earlier planner accounted for wrapped text by growing each card vertically. Long technical identifiers produced narrow columns of wrapped rows and many single-card chapters. This also split closely related records into extra relationship pages. The new planner compares a small set of wider copies before assigning pages. A candidate must improve the measured layout estimate at the existing projected font size. Authored geometry and routes remain exact in the original appendix. Each original edge still has one derived home with its typed endpoints and named ports.

Both matched books use a 1320 by 980 planning frame and a minimum label target of 22. Headless Chrome measures SVG text at its fitted size in the landscape print preview.

| Projection | Total sheets, baseline → wider → Office reserve | Minimum fitted CSS px | Median fitted CSS px | Clipped derived rows |
| --- | ---: | ---: | ---: | ---: |
| First level | 28 → 15 → 19 | 8.18 → 13.30 → 13.30 | 12.11 → 15.61 → 16.87 | 0 → 0 → 0 |
| All nested records | 49 → 26 → 31 | 8.18 → 11.80 → 11.80 | 12.11 → 16.41 → 14.39 | 0 → 0 → 0 |

The first-level PDF has selectable text, vector draws, and working internal destinations. Raw captures compare the same package record in both versions. Minimum print text still depends on frame dimensions, font measurements, and graph density. Print legibility at every paper size remains outside these results.

The wider-card version's first book encountered an Office height refusal on a derived document card. DrawingML's row estimate differs from the browser's word wrapping. Reserving both envelopes on the generated cards lets both books build their derived slides. Standalone package and relationship pages from both cases reopened as editable PPTX shapes, with both attachment endpoints on each sampled relationship and exact embedded native values. The complete books still explicitly refuse at their exact `spdx-schema-2-3` appendix. Its authored document card is 380 pixels high and the current Office estimate requires 616. View layout keeps that authored geometry.

## Reproduce

Download the pinned schema and check its SHA-256, `239208b7ac287b3cf5d9a9af23f9d69863971102a5e1587a27a398b43490b89b`. Run the [verification driver](../../tools/verify_publication_density.py) with an installed DiagramEngine package, Chrome, Playwright and pypdf. Use the first run's saved native sources for the second run.

```powershell
python tools/verify_publication_density.py SPDX_SCHEMA BEFORE
python tools/verify_publication_density.py SPDX_SCHEMA AFTER --source-directory BEFORE
```
