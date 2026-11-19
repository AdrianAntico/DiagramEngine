# DiagramEngine production module dependency witness

The [runnable example](../../examples/production-module-dependencies.py) draws the real static module dependencies of the DiagramEngine browser runtime, Node kernel, and standalone Studio. It starts at the six maintained JavaScript entry modules and follows literal local imports and re-exports at private source commit `71ff4c364f2b14d5c9763f18fbfb285e4e4d3593`, tree `a0d2b37a95945acd79ff8cb542d613328ef0ae67`.

The graph contains 38 source modules and 84 directed dependencies. Two directory groups sit inside the outer repository group. Every connector points from the importing module to the imported module, with one native connector per ordered pair. Multiple declarations for the same pair retain their line numbers and original spellings in the connector metadata. The graph represents source dependency, with ordinary static relative ECMAScript declarations in the pinned source as its scope. Package dependencies, dynamic calls, CommonJS, IPC, Python and R imports, test drivers, and the build process are outside that scope.

esbuild 0.25.12 independently confirmed the exact module and dependency sets from its metafile. The check used the six entry modules, treated third-party packages as external, and selected local `import-statement` relationships. The private repository supplies all module names and relationships. The authored diagram uses a neutral grouped grid as the initial input to explicit layout.

## Reproduce

Run the example with the installed Python package and a DiagramEngine checkout whose Git object store contains the pinned source commit.

```powershell
python examples/production-module-dependencies.py --repo C:/path/to/DiagramEngine --output C:/path/to/modules.diagram.json --receipt C:/path/to/source-receipt.json
```

The diagram includes native stable node and edge identities, labels, groups, and orthogonal directed connectors. The receipt records source paths, Git blob IDs, SHA-256 hashes, declaration lines, and import spellings. Repository worktree edits are immaterial to the extraction because the example reads committed Git objects.

The installed Python verification applied the existing ELK layered layout to the authored input. It preserved every native edge record and the node IDs, labels, parent IDs, ports, and metadata. Native save/reopen and reconstruction from generated Python reproduced the arranged diagram exactly. The native JSON can also be opened from installed R with `DiagramEngine::Open()`.
