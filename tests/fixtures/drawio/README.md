# Grouped diagrams.net round-trip fixture

This is a compressed local XML export from diagrams.net. The input was a fresh illustrative DiagramEngine diagram with a group, two rectangular steps, a database stencil, two directed connectors, fixed anchors and two manual bends. Only the literal diagram was loaded in the network-isolated editor. The Review label was edited there before export.

diagrams.net moved the internal connector into the group and stored its bends relative to that group. The fixture retains the target application's bytes. The regression checks the translated native bends, group membership, styles, arrow directions and exact anchor fractions.
