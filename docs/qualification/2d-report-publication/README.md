# DiagramEngine cost in offline report publication

These runs used installed DiagramEngine packages on Windows, the small 12-node and dense 40-node fixtures, and ReportIntelligence at `4f3f11fc035b0eced117718a76c6eb195d8763c5`. The DiagramEngine baseline was `fadbcbb2c6cf906e8c935db1c4192dfa62913f1a`. [Download the frozen standalone and RI reports with the editable diagrams](https://github.com/AdrianAntico/ReportIntelligence/raw/4f3f11fc035b0eced117718a76c6eb195d8763c5/demonstrations/desktop-performance/total-cost/diagram-reader.zip).

## Native owner costs

Median milliseconds across four fresh processes. Asset timings start with the namespace imported and its asset cache empty. RI requests R's separate style/script parts and Python's combined Assets HTML. The native rendering probes use assets disabled and the same released dense document. They check repeat output and the R wire representation against the original general encoder.

| Operation | R before | R after | Python |
| --- | ---: | ---: | ---: |
| First asset request | 39.9 | 24.0 | 8.0 |
| Dense native Open | 1.9 | 1.9 | 5.6 |
| Dense document JSON | 30.2 | 18.1 | 0.7 |
| First dense Render | 29.4 | 16.3 | 6.5 |
| Repeat dense Render | 28.5 | 2.8 | 6.5 |

R searched for two installed resources independently. A diagnostic replay measured about 4.5 ms per lookup. R also normalized the runtime string and ran a regular expression across it to discard one trailing newline. The full newline-processing stage took 6.7 ms on the 2.8 MB script. The new loader takes its root directly from the loaded namespace, reads through binary connections, and excludes the final line ending at the byte boundary. Interior CR normalization and escaping embedded HTML delimiters still occur. Python reads UTF-8 text, normalizes newlines in its I/O layer, then applies two string replacements. Its separate replay took 2.2 ms for the script read and 3.1 ms for the replacements. Component probes are separate from end-to-end samples.

R's document encoder preserves a specific numerical and string representation. For repeated records, it used to visit keys and construct complete objects again whenever a record changed. On the native 2D render path it now encodes shared columns once and assembles rows in the supplied field order. The ordinary Save encoder remains an independent byte oracle. Subsequent renders can reuse one exact serialized document's wire JSON, with a 4 MiB limit on both the witness and encoded value. Public Open validation still runs. The tests exercise a changed label, signed zero, differing metadata field order, Unicode, an embedded script delimiter, and refusal of an invalid edge.

## Installed RI results

Median milliseconds, four processes per host, size and revision. Cold is the first public export after the application is constructed. Warm immediately repeats the same export. Baseline and candidate runs alternated order. Every timed file matched its frozen SHA-256. The separate standalone and RI publishers also reproduced all eight frozen reference files.

| Export | R before | R after | Python before | Python after |
| --- | ---: | ---: | ---: | ---: |
| Small cold | 270 | 260 | 123 | 126 |
| Small warm | 184 | 171 | 115 | 111 |
| Dense cold | 314 | 291 | 212 | 215 |
| Dense warm | 223 | 192 | 197 | 200 |

The full reader opens the HTML with the network disabled, waits for routed edges, selects a connector, follows its destination, selects the node, and changes appearance. It checks selection, theme, viewport and page exceptions. Four fresh Chrome sessions per file and revision produced the following medians. Identical HTML and opposite movements across fixtures give no basis for claiming faster reader software.

| Reader task | Before | After |
| --- | ---: | ---: |
| Small R | 992 | 1,021 |
| Dense R | 1,028 | 1,016 |
| Small Python | 972 | 931 |
| Dense Python | 1,011 | 1,020 |

[Export timings and digests](exports.csv) · [Reader actions](reader.jsonl) · [Old R probes](owner-probe-old.jsonl) · [New R probes](owner-probe-new.jsonl) · [Python probes](owner-probe-python.jsonl).

From the extracted fixture directory use `Rscript owner-host.R` and `python owner-host.py` in separate fresh processes. Use the [RI export programs and offline reader procedure](https://github.com/AdrianAntico/ReportIntelligence/tree/4f3f11fc035b0eced117718a76c6eb195d8763c5/docs/competitive/suite/desktop-reader/total-cost/diagram-reader/document-construction) to reproduce the end-to-end measurements.
