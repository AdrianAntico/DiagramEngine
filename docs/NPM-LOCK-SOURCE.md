# Draw a dependency view from an npm lockfile

`ImportNpmLock` turns a local npm version 2 or 3 lockfile into a native editable diagram. Start at the project root or select exact entries in the lockfile's `packages` map to examine a particular subsystem.

```python
from diagramengine import Arrange, ImportNpmLock, ReconcileRevisions, Save

scope = ['node_modules/minipass-fetch', 'node_modules/minipass-pipeline']
base = ImportNpmLock('before/package-lock.json', scope, title='npm CLI stream dependencies')
reviewed = Arrange(base)
Save(reviewed, 'reviewed.diagram.json')

incoming = ImportNpmLock('after/package-lock.json', scope, title=base['title'])
result = ReconcileRevisions(base, reviewed, incoming)
if result['status'] == 'ready':
    Save(result['document'], 'refreshed.diagram.json')
else:
    print(result['conflicts'])
```

Omit `package_paths` to start with the project root. Use `include_dev=True` to include recorded development declarations and `include_optional=False` to omit optional connectors. Each option preserves excluded declarations in the source node's review metadata. Generated code, including `Code(reviewed, "r")`, reconstructs the native diagram. Lockfile parsing runs in Python.

Use `diagram_import_npm_lock` over MCP or `import-npm-lock INPUT OUTPUT --package-path LOCATION` in the workspace CLI. Repeat `--package-path` to select more exact locations. Use `--include-dev` and `--exclude-optional` to set the declaration scope. Native output opens in Studio or installed R.

The [reproducible MCP workflow](../tools/verify_agent_npm_workflow.py) demonstrates both pinned releases below. Save the input files as `npm-11.6.2.json` and `npm-11.6.4.json` in a new workspace. Run the script against that directory with `diagramengine[agent,preview]` and installed Chrome. It compares two rendered designs, corrects text contrast and caption placement, retains reviewed native edits as the locked version changes, and exports the exact reviewed diagram.

![Refreshed npm lockfile diagram rendered by the installed engine](images/overnight-npm-lock-publication.png)

## Read the diagram

- Blue nodes are the selected roots. Green nodes are discovered dependencies. Each node shows the recorded name and version when available. Nested nodes also show their immediate containing package or workspace.
- Arrows run from the declaring package to the first recorded package slot found when searching its local and ancestor `node_modules` directories. Amber dashed lines indicate optional dependencies. Purple dashed lines indicate development dependencies.
- Package identities follow exact lockfile locations, so different installations of the same name stay separate. Connectors retain all evidence pointers when more than one declaration points to the same slot.
- Diagram metadata binds the original bytes by SHA-256 and records the view scope. Each node holds its location, known name and version, package flags, and review observations. Each connector retains the exact JSON declaration pointers and the matched location. Retain the lockfile and its original repository revision separately for source replay.
- `optionalDependencies` overrides a same-name entry in `dependencies`. The suppressed required declaration remains a review observation. Package aliases require a matching recorded target name.

## Review boundaries

An arrow is an observation about the supplied lockfile. Compatibility, version-range satisfaction, package authenticity, platform availability, and actual module loading require separate evidence. Peer requirements, missing or name-mismatched slots, unsupported selectors, and symlink records remain review observations. A nearer linked slot blocks a farther match. To inspect a workspace package itself, supply its recorded location such as `workspaces/arborist`, if present.

The import reads only the explicitly supplied UTF-8 file. It omits artifact URLs, integrity fields, lifecycle scripts and unrelated metadata. Package installation, registry queries and code execution are outside the importer. Version 1, hidden lockfiles without a root record, malformed locations or used dependency fields, duplicate keys, and oversized inputs and views produce explicit errors. The limits are 16 MiB, 30,000 package records, and 256 nodes, 1,200 connectors and 4,000 declarations per view. Choose narrower exact locations for larger graphs.

The npm CLI example uses two public releases with the same lockfile scope. Its `minipass-fetch` record moves from 4.0.1 to 5.0.0, while three `minipass` locations stay separately identifiable. Use the two original releases to reproduce the refresh. [npm CLI 11.6.2 lockfile](https://github.com/npm/cli/blob/072253549d774893a3689341dbc660cb845ebcfe/package-lock.json) · [npm CLI 11.6.4 lockfile](https://github.com/npm/cli/blob/52714855e62a196fb853872f5106803605ab0ec4/package-lock.json)

The format and lookup conventions are documented by npm and Node.js. [npm lockfile format](https://docs.npmjs.com/cli/v11/configuring-npm/package-lock-json) · [npm optional dependency rules](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#optionaldependencies) · [Node.js local module search](https://nodejs.org/api/modules.html#loading-from-node_modules-folders)
