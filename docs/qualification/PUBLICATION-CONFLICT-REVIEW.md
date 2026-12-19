# Review several source conflicts in one pass

The source publication workflow can present up to 32 exact decisions for a refresh. Open the conflict edition's `review.html`, compare the saved base, reviewed edit, and incoming value for each field, then download one decision file. The prior editable publication remains open in the review. Each **Locate** action follows the native identity back to its source object. [Publication workflow](../SOURCE-HIERARCHY.md#publish-directly-from-a-local-source)

The native kernel inventories choices while replaying over a provisional copy. It discards that copy when user decisions remain. Structural conflicts retain the existing first-conflict review when the provisional combination fails validation. Eligible conflicts and their order are bound to the same previous publication receipt. Downloaded choices also carry fingerprints for the previous publication, incoming source and reviewed source. The eventual refresh checks all current receipts and validates the completed native diagram before publishing.

## Held-out CPython workflow

The input was the official [CPython 3.14.0 build workflow](https://github.com/python/cpython/blob/ebf955df7a89ed0c7968f79faec1de49f61ed7cb/.github/workflows/build.yml) at commit `ebf955df7a89ed0c7968f79faec1de49f61ed7cb`. The UTF-8 YAML file SHA-256 was `15d0b03ef5bb1e74afeb52213280e98d7fee29f0a97abd7e9724e949b3bbee2e`. The selection contained change detection, docs, ABI, WASI and Linux cross-building. It included three opaque reusable workflow references and seven declared connectors. All source was read as data.

The experiment deliberately edited four job display names in the incoming YAML. Independently it assigned four review labels and restyled the published Linux cross-build node. The source changes were a synthetic next edition of the pinned workflow. The comparison used the same base, same selection, same independent review, same mixed decisions and bounded Chrome review settings.

| Job ID | Incoming name | Reviewed label | Choice |
| --- | --- | --- | --- |
| `build-context` | Detect changed code | Changes detected | Reviewed |
| `check-docs` | Publish docs review | Review generated docs | Incoming |
| `check-abi` | ABI validation | Review ABI deltas | Reviewed |
| `build-wasi` | Build the WASI target | WASI review build | Incoming |

| Observed task | Published parent `e6a48f30` | Multiple-choice review |
| --- | ---: | ---: |
| Blocked refresh editions | 4 | 1 |
| Publish attempts including completion | 5 | 2 |
| Final editable pages | 2 | 2 |
| Exact source node identities | 8 | 8 |
| Exact declared connections | 7 | 7 |

In headless Chrome, **Download decisions** enabled only after all four field choices were made. Submitting its actual download yielded the same complete native book as the sequential baseline. The reviewed cross-build fill `#DCEEEA` survived and the earlier publication bytes were unchanged. The public R API rediscovered the four choices from the same saved diagrams, accepted the browser-generated file and reproduced both pages. These observations establish fewer publication attempts for the matched workflow. Human review speed and acceptance remain unevaluated.

## Reproduce the matched task

Save the pinned YAML under `.github/workflows/build.yml` and publish with selection `build-context`, `check-docs`, `check-abi`, `build-wasi` and `cross-build-linux`. Use headless Chrome and `SourceDeliveryParams(max_candidates=1, refinement_passes=0, max_review_pages=30, redesign_trials=0)` for a fixed review budget. Create the incoming copy under another directory with the same final path, edit only the four job `name` fields, then save a separate reviewed native diagram using the reviewed labels and cross-build fill above. Supply the earlier publication as `previous` and the edited diagram as `reviewed` to `PublishSource`. Collect the four choices in Chrome and submit the downloaded file as `decisions` to a fresh output directory.

`tests/test_source_workflow.py` exercises mixed decisions in the rendered browser, native numeric and string identity separation, partial decisions, stale input refusal, fingerprint-bound review receipt verification, the 32-decision limit and the unresolved structural validation path.
