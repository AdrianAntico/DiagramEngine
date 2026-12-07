# Repeated saves of an editable 2-D diagram

A second Python Save on the unchanged 40-node, 91-edge report graph took 7.58 ms before and 2.08 ms after this change. This is the median of five fresh-process medians, each over 20 timed saves to alternating file paths. The corresponding 12-node, 9-edge fixture took 2.03 ms before and 0.78 ms after. Every timed save also had its file bytes checked outside the timer. [Individual samples](saveproof-owner.jsonl).

The earlier 22 ms observation was a profiled call. In this run cProfile measured 21.54 ms in the old Save, including 20.06 ms in validation. Detaching and checking all finite JSON data traversed 5,298 values (10.49 ms). There were 342 configuration checks (6.08 ms inclusive), plus graph envelope, IDs, ports, connectivity and wire-size checks. The final JSON serialization took 0.73 ms. Inclusive profile times overlap.

Python retains one validated archive of at most 1,048,576 characters and a private JSON snapshot. For the same mutable diagram object, a repeat Save compares its live contents with that snapshot. Comparison checks exact built-in types, mapping keys and order, ordered arrays, and the sign of floating zero. A mismatch takes the original validated path before the destination is written. The snapshot has no references into the caller's mutable containers. A matching save still writes the requested file. Legacy inputs, source files and other document formats retain normal validation; alternating different graph objects do not qualify for this one-entry reuse. The warm profile measured 7.08 ms in the new Save including 5.66 ms comparing contents. Full validations, graph detachments and JSON serializations all fell from one to zero for that call. [Earlier profile](saveproof-profile-before.json) · [Revised profile](saveproof-profile-after.json).

## Installed ReportIntelligence exports

| Public export median, ms | Python before | Python after | R control |
| --- | ---: | ---: | ---: |
| Small cold | 105.1 | 98.8 | 104.1 |
| Small warm | 41.5 | 35.9 | 48.6 |
| Dense cold | 135.0 | 132.9 | 123.1 |
| Dense warm | 53.6 | 51.2 | 51.1 |

Seven rounds rotate the host/build order and alternate the fixture order. Each installation and size gets a fresh process, with cold and warm exports in that process. All 84 exports matched the corresponding previously published SHA-256. The observed dense warm difference for the whole export was 2.4 ms; the ranges overlap. The optimization applies to repeated saves, so the cold differences should not be attributed to reuse. [Individual export calls](saveproof-exports.csv) · [Medians and ranges](saveproof-summary.txt).

## Offline reader

| Full reader median, ms | Before | After |
| --- | ---: | ---: |
| Small Python | 985 | 946.5 |
| Small R | 1004.5 | 995 |
| Dense Python | 1019.5 | 997 |
| Dense R | 1008.5 | 982 |

Four fresh Chrome sessions per fixture, host and publication checked opening, following a connection, selecting its destination, and changing appearance with the same selection and viewport. All 32 sessions completed without page errors. Browser bytes matched; reader timing variation does not establish a rendering improvement. [Reader action records](saveproof-reader.jsonl).

## Reproduce

Use the [ReportIntelligence environment and fixture instructions](https://github.com/AdrianAntico/ReportIntelligence/tree/21b12732599f03860b3aa8160a2b3749d994ca9f/docs/competitive/suite/desktop-reader/total-cost/diagram-reader/python-warm-export). Hold RI Python at 21b12732, the prior installed native R stack fixed, and use the published DiagramEngine ab046ab5 baseline. The candidate incorporates subsequent main through 35f5884a; those intervening commits left the tested Python save implementation and public 2-D runtime assets unchanged. Install the candidate Python wheel separately. From an external fixture directory with both JSON documents, the frozen hashes, and the public R and Python export drivers, run:

```text
python saveproof-batch.py <Rscript> <candidate-install-folder>
python reader.py saveproof-before saveproof-after --rounds 4
python saveproof-profile.py <output-profile.json>
python saveproof-owner.py dense <before-or-after> <round>
```

Save reader output as ASCII or UTF-8 in saveproof-reader.jsonl before running saveproof-summary.py. Run the last two commands under each Python installation. The independent owner timer checks actual writes. The installed repeat-save, precision and RI diagram republication tests passed (13 tests). They cover equal-valued type changes, signed zero, key and list order, nested aliases, source-file edits, omitted defaults, dangling endpoints and malformed replacements. A valid edit revalidates once; a subsequent unchanged save reuses it. A refused edit preserves the previous destination bytes.

[Download the byte-identical reports and fixtures](https://github.com/AdrianAntico/ReportIntelligence/raw/21b12732599f03860b3aa8160a2b3749d994ca9f/demonstrations/desktop-performance/total-cost/diagram-reader.zip).
