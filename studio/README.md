# DiagramEngine Studio

Studio uses DiagramEngine?s native model and React Flow editor. A Windows portable folder includes Electron. Open **DiagramEngine Studio.exe** with the other files still beside it. Visual editing, local project storage, and diagram JSON, Mermaid, DOT, and draw.io export work without a system Node.js, R, or Python installation.

## First project

1. Open Studio and edit the starter flowchart. Use the diagram toolbar and properties to add or group nodes and change connections.
2. Save as `studio.json` in a workspace directory. Use Save As to keep a separate copy.
3. Switch to **Code** or **Split**. Select R or Python, then use **Generate from diagram** or enter source that assigns its result to `diagram`.
4. Choose **Build diagram**. The first execution of a given source version in that workspace prompts for approval. The project runs with your operating-system permissions. Treat the source and all its imports as trusted code.
5. Make another visual edit and save. Open **Visual overrides** to inspect or remove changes. A rebuild applies the same operations to the new source result. Studio reports a conflict when the source and visual editor independently change the same field.

Code builds use installed DiagramEngine in the selected interpreter. Set `DIAGRAMENGINE_PYTHON` or `DIAGRAMENGINE_RSCRIPT` before launching Studio to choose an executable. Without an override, Studio uses `python` or `Rscript` from PATH. The editable PowerPoint command uses the installed Python exporter. These interpreter integrations are separate from the portable editor.

## Workspace and agent CLI

`studio.json` contains the project version and revision, source text and language, the last native source build, and ordered visual operations. Native IDs keep their string or numeric type. Visual operations carry old and new values, allowing replay and conflict detection without rewriting handwritten source. A `.destudio` file contains the same data-only project. It can be opened directly, packed, or unpacked. It does not copy external inputs or dependencies.

Run these commands in an agent's ordinary terminal. The portable folder also includes `studio-cli.cmd`, which runs the same commands with bundled Electron instead of system Node.js.

```powershell
node studio/dist/cli.mjs init ./my-project "Analysis workflow"
node studio/dist/cli.mjs inspect ./my-project
node studio/dist/cli.mjs validate ./my-project
node studio/dist/cli.mjs set-label ./my-project request "Load observations"
node studio/dist/cli.mjs export ./my-project ./diagram.py python
node studio/dist/cli.mjs source ./my-project ./diagram.py python
node studio/dist/cli.mjs build ./my-project --trust-source
node studio/dist/cli.mjs export ./my-project ./diagram.pptx pptx
node studio/dist/cli.mjs pack ./my-project ./project.destudio
node studio/dist/cli.mjs unpack ./second-project ./project.destudio
```

Use the CLI or a same-directory atomic replacement when editing the workspace while Studio is open. A clean session refreshes in place. Save publishes visual edits to the workspace. Unsaved edits are checkpointed to the local Studio profile for recovery. If an external update conflicts with unsaved changes, use Save As to keep both versions. CLI and Studio saves refuse stale revisions and coordinate with an adjacent lock file. If a writer crashes and leaves that lock behind, first confirm no writer is active.

## Build the portable folder

From a development checkout on Windows with Node.js installed:

```powershell
npm ci
npm --prefix studio ci
node studio/node_modules/electron/install.js
npm --prefix studio run build
npm --prefix studio test
node studio/package-windows.mjs C:/path/to/new-studio-folder
```

The desktop renderer runs in Electron's sandbox with context isolation and no Node integration. It uses a fixed preload API. Studio never builds imported source on open. The external build process is separate from the renderer and has the user?s normal privileges.

## Current scope

The source editor is plain text. Linked analytical components, a component palette, and combined analytical PowerPoint export remain available through the DiagramEngine packages outside Studio. The portable build is an unsigned directory distribution. Installer, bundled language runtimes, embedded asset packaging, independent usability, and screen-reader acceptance are pending.
