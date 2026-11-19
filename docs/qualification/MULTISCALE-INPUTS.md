# Multi-scale publication source fixtures

The [bilingual-native fixture generator](../../examples/multiscale-publication.py) creates three editable DiagramEngine source graphs and two visual systems per graph. The builder uses the installed Python API. The resulting files also reopen in the installed R package. Executive uses a light editorial palette and technical uses a dark teal palette. Both use the same graph, typography roles, native geometry, and relationships. The supplied group boundaries describe the source domains. The production publication engine determines the generated page arrangement.

| Witness | Native nodes | Source objects | Groups | Native relationships |
| --- | ---: | ---: | ---: | ---: |
| DiagramEngine software architecture | 255 | 242 | 13 | 419 |
| Native reconstruction computation | 50 | 41 | 9 | 45 |
| Controlled release operations | 75 | 60 | 15 | 77 |

## DiagramEngine software architecture

The enterprise-scale graph reads committed files from `eac926bfc5a0735595be5a0b0ac4b37b4947421d`. It combines the [production module witness](MODULE-DEPENDENCY-WITNESS.md) with the root and Studio npm lockfiles at that revision. The 242 source objects comprise 40 referenced local source modules, 199 workspace and locked package instances, and three declared dependencies without a locked instance. Instances are keyed by workspace and lockfile location, retaining duplicate package names across versions or workspaces.

The source relationships comprise 90 static local imports or re-exports, 309 lockfile declarations, and 20 module-to-package connections with 21 literal import declarations. Each lock connection retains its dependency kind, requested specifier and resolved lock path where supplied. Each module connection retains the declaration spelling and line. npm’s Arborist virtual inventory independently matched all 166 root and 33 Studio records and all 309 dependency requests. The esbuild metafile independently matched all 21 admitted package imports. The scope is literal import structure and declared supply relationships, including optional and development packages. Runtime execution, deployment topology, dynamic imports, built-ins and external package source are outside that scope.

## Native reconstruction computation

The component graph reads the three pinned Python modules implementing raster observation, native reconstruction and review. Connections represent statically resolvable direct calls from top-level function bodies to admitted module-level symbols. It covers 41 declared functions and 45 connections, with declaration locations, Git blob IDs, and SHA-256 provenance. CPython bytecode independently witnessed 65 global-name loads at the recorded direct-call locations. Nested lexical scopes, AST forms with dynamic dispatch, and external module calls are outside the extraction. No reconstruction or scientific calculation is executed.

## Controlled release operations

The prepared scenario combines 60 components across five operating domains. The 57 explicitly supplied handoffs cover standard, major and emergency branches, readiness retries, deployment and rollback, incident recovery, and closure. Twenty separate shared-service uses connect the phases to their declared operational dependencies. Identify handoffs and service uses by their metadata when analyzing precedence. The fixture also keeps numeric identity `1` distinct from string identity `"1"` and stores signed zero and the next binary64 value above one.

## Reproduce

Use an installed DiagramEngine package and a repository that contains the pinned source revision. Choose a new evidence directory outside the checkout.

```powershell
python examples/multiscale-publication.py C:/path/to/new-witnesses --repo C:/path/to/DiagramEngine
```

Use `--fixture enterprise`, `--fixture computation`, or `--fixture operations` for a single source. Each fixture folder contains the raw native graph, the executive design, and the technical design. The receipt records each native SHA-256 digest, source provenance, and graph counts. The baseline installed Python and R packages reopened all nine files. Comparing the native content with visual records removed found the same groups, coordinates, metadata, typed identities and relationships in both designs. The operational precision witnesses survived both languages.
