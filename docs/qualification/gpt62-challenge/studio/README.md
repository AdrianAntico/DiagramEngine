# Studio authoring evidence

The [matched Find driver](../../../../studio/verify-find-edit.cjs) uses the same [native fixture](../../../../tests/fixtures/staggered-corridors.json), sequence of three typed edits, and assertions in both builds. It records each intentional action from opening Find through applying the edit. Each build is tested in a hidden profile and then reopens its saved project in a new Electron process. The candidate tests the inline result action and both supported keyboard contexts.

The [receipt](measurements.json) records the matched action counts and the separate blank-project pipeline workflow. The [rendered pipeline](pipeline.png) and [editable native document](pipeline.json) come from the public authoring and publication workflow. The [SVG](pipeline.svg) is the actual Studio file export. All fixtures are illustrative.

With locally built baseline and candidate portable folders, use installed Playwright and run from the candidate root. Each command takes an external evidence directory.

```text
node studio/verify-find-edit.cjs BASELINE_PORTABLE EVIDENCE tests/fixtures/staggered-corridors.json baseline
node studio/verify-find-edit.cjs CANDIDATE_PORTABLE EVIDENCE tests/fixtures/staggered-corridors.json candidate
node studio/verify-common-workflows.cjs CANDIDATE_PORTABLE EVIDENCE pipeline
```
