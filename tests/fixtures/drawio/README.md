# Grouped diagrams.net round-trip fixture

This is a compressed local XML export from diagrams.net. The input was a fresh illustrative DiagramEngine diagram with a group, two rectangular steps, a database stencil, two directed connectors, fixed anchors and two manual bends. Only the literal diagram was loaded in the network-isolated editor. The Review label was edited there before export.

diagrams.net moved the internal connector into the group and stored its bends relative to that group. The fixture retains the target application's bytes. The regression checks the translated native bends, group membership, styles, arrow directions and exact anchor fractions.

## Independently authored nested groups

The diagrams.net editor imported a hand-authored seed with three shapes and an attached connector. Arrange > Group created an inner Intake/Review group and then an outer group containing the inner group and Archive. The editor was offline after loading. It saved the compressed `nested-authored.drawio` file directly. The source uses native unlabelled groups, a database stencil, fixed connector offsets 0.25 and 0.625, and group-local bends at (145, 14) and (145, 115). The installed hosts recover document bends (200, 74) and (200, 175). Literal export reopens in diagrams.net with both groups and reimports with the same positions, hierarchy, and attachment geometry.
