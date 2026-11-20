# DiagramEngine package delivery

This release covers source reconstruction, publication review, Studio authoring, portable execution and native Office editing. Checks started from private main at `855f1ef1f4c24b387215a717bab5d9e18e7de197`. R and Python were installed in separate test locations. Browser, Studio and Office checks ran in the background.

## Source revisions and publication

R, Python and MCP can now resolve eligible review conflicts using the exact competing values. A current decision can keep the visual edit or accept the incoming source value. Earlier decisions cannot apply to a changed alternative. Structural choices still require an explicit revision. The publication reader shows the contested metadata key alone and distinguishes an absent key from an explicit null.

Three committed revisions of DiagramEngine's own module graph supplied a repeatable example with 84, 85 and 117 declared links. An editorial review retained its label while the chosen incoming metadata remained null. The accepted book reopened and refreshed again while retaining the reviewed label and exact new graph. A changed incoming label refused the earlier decision. Chrome inspected both conflict types and the accepted publication. Generated R and Python reconstructed the 117-link appendix. [Read the decision contract](../REVISION-REVIEW.md#resolve-competing-field-edits) · [See the actual metadata conflict](../images/publication-metadata-conflict.png) · [Reproduce the workflow](../../tools/verify_publication_choices.py)

## Reconstruction

The local reader now retries isolated printed labels in detected outlines and verifies broad, symmetric filled arrowheads on supported cardinal strokes. On the published Graphviz automaton, accurate assigned labels increased from zero to eight across nine detected states. Its transitions still required review. On the published Rössel DAG, accurate label assignments increased from two to seven across seven detected regions. The reader confirmed two directed links from present stroke evidence. The other links and one outline remained unresolved. Both cases retained the existing detected outline coordinates. The DAG preserved both attachments through a Chrome label edit, exact Undo, R/Python reopening, and structural PowerPoint export. [Graphviz diagram](https://graphviz.org/Gallery/directed/fsm.html) · [Rössel original](https://commons.wikimedia.org/wiki/File:Directed_acyclic_graph_2.svg) · [Image support and refusal boundaries](../IMAGE-RECONSTRUCTION.md)

## Studio authoring

Nine existing project and source actions are available through Commands in the Diagram workspace. In an isolated hidden Electron run, a keyboard label edit preserved typed IDs and exact numeric values through Undo and Redo. Python source generation and an explicit rebuild worked from Commands. The build confirmation and dirty-project protection stayed active. Cancelling Save As preserved the project. A fresh process reopened the saved source and native diagram exactly. Three actions were measured for discoverability only. [Studio Commands screenshot](../images/studio-project-command-search.png) · [Reproduce the installed workflow](../../studio/verify-command-workflows.cjs)

## Portable Windows build

The earlier portable build failed to arrange a diagram from source when the host Node installation was outside PATH. Studio now makes Electron's included Node runtime available to both bundled interpreters. With only system directories in PATH, a fresh portable workspace executed an explicitly trusted layout in Python 3.12.10 and R 4.5.2. Both produced the same native layout, typed endpoints, signed zero and one-ULP value and exported editable PowerPoint files. Missing source consent still refused. Packaged Python also read the tested PDF navigation and reconstructed the source-bound outlines from a photograph. Shared dependency directories now produce third-party notices, and the bundled R verifier emits a valid package receipt. [Portable source-build test](../../studio/verify-portable-layout.cjs) · [Build a portable folder](../../studio/README.md#build-the-portable-folder)

## Native PowerPoint

The retained photographed player-analysis diagram has two separately authored outputs on its Game data cylinder. Before the correction, PowerPoint merged their connection sites during a move and resize. The revised deck kept both outputs at their authored offsets through actual hidden PowerPoint 16 editing, Save As and reopen. All nine attachment pairs and the archived native document survived. R and Python produced the same slide geometry. [Before in PowerPoint](../images/office-cylinder-ports-before.png) · [After in PowerPoint](../images/office-cylinder-ports-after.png) · [Native export contract](../POWERPOINT.md)

Named off-center ellipse ports now attach on the contour in Studio, SVG and PowerPoint. A local Graphviz-derived authoring witness used two explicitly reviewed edges. In actual Chrome, the attachment points stayed on the ellipse during resizing and the mounted editor, attachments and Undo remained intact. PowerPoint preserved the two distinct sites after moving and resizing the editable ellipse, editing its label and reopening the slide. A separate four-connector move, resize and reopen kept the native ellipse preset and used its actual cardinal sites.

## Qualification scope

The maintained suite uses installed runtimes and separate browser and Office checks. The captured baseline exposed four Windows MCP tests using a stderr handle that a prior test had closed. Passing the current stream to the actual MCP transport keeps the same native requests and assertions. The runner now also executes all maintained R drivers, including fixtures for typed publication compartments, picture fitting and quiet ports.

The installed runtime qualification is bound to `22262d7b619980fdc307fc3b31fb8005b49b5baa`. The subsequent evidence update changes documentation and captures only. Python passed 373 tests and 126 subtests. The five skipped checks require optional owner packages or the unavailable LibreOffice hosts. R passed all 60 maintained regression and fixture cases. Studio passed 29 unit tests, and the packaged keyboard workflow passed with a system-only PATH. Five focused JavaScript routing and edit-source drivers also passed. The portable folder contains the exact tested wheel files, installed R package and matching Studio renderer.

These are workstation measurements and selected professional workflows. Broader unfamiliar-image recognition, independently observed human workflows, clean-machine testing and platform coverage remain open. The readiness scorecard retains its existing ratings.
