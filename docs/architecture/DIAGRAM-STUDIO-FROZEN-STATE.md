# Frozen Diagram Studio for Windows

**Maintenance only, effective November 22, 2026.** The last standalone Windows build is preserved for supervised private use. Developing the R and Python packages, their public APIs, native formats, publication tools and MCP remains active. A new explicit Studio assignment is required to change or replace the frozen application.

## Restore the application

The private release holds the portable Windows x64 distribution, its exact build inputs and verification records. The existing installation and its shortcuts were retained. [Download the frozen checkpoint](https://github.com/AdrianAntico/DiagramEngine/releases/tag/diagram-studio-frozen-2026-11-22)

| Identifier | Frozen value |
|---|---|
| Annotated source tag | `diagram-studio-frozen-2026-11-22` |
| Commit used to build the installed application | `e33ea8c50267a6e7e3572ccd9cdb6d992f1c0675` |
| Source tree | `cf1603edf83f04729c4650721561e1831914e8a1` |
| Qualification checkpoint | `b89e2881c9112d40a1ac293beb33f57374ee2980`, tree `f087b9225651192369ab3b24124701fbde7ea6ab`. Its four changes from the build are qualification and documentation files. |
| Windows app | Studio manifest 0.1.0. Windows executable file and product version 45.3.2 identifies Electron. |
| Runtime | Electron 45.3.2, Chromium 156.0.8078.100, embedded Node 24.22.2, Python 3.12.10, R 4.5.2, both DiagramEngine packages 8.0.0. |
| Installed executable | `%LOCALAPPDATA%\Programs\DiagramEngine Studio - Professional Authoring\DiagramEngine Studio.exe` |
| Windows distribution | `diagram-studio-windows-x64.tar.gz`, SHA-256 `2ce27457a1ca98323d9f71b31b73bc310df962faef15c93f2d4cea8e2bdfb804` |

1. Download the private Windows distribution. Compare `(Get-FileHash .\diagram-studio-windows-x64.tar.gz -Algorithm SHA256).Hash` with the digest above.
2. In a **new empty directory**, run `tar.exe -xf C:\path\to\diagram-studio-windows-x64.tar.gz`. Start `.\DiagramStudio\DiagramEngine Studio.exe`. Keep the entire directory together, including `resources\app` and `resources\runtime`. A user-level installation in a new location can also be made with the bundled `install-studio.cmd`. Its destination must be unused.
3. On the original workstation the Start menu entry is `Programs\DiagramEngine Studio.lnk` and the existing taskbar pin is named `Electron.lnk`. Both resolve directly to the executable above. On another workstation, create shortcuts to the executable in the restored location. Open a copy of an existing `.destudio` to verify the restoration. User-authored projects, recovery data, provider credentials and profile settings belong to their owners and are outside the portable archive.

## Architecture and maintenance boundary

| Area | Authority at the freeze |
|---|---|
| Native document | `schema.json`, the R/Python packages and the shared model/kernel define typed nodes, edges, port attachments, group-relative geometry, styles, finite numeric values and validation. Integer and string identities stay distinct. Manual geometry persists through Save/Open. [Native contract](../CONTRACT.md) |
| Visual interaction | React 19.2.8 and React Flow 12.11.2 provide the editor canvas, handles, selection and manipulation. Dagre 3.1.1 and ELK 0.12.1 support explicit arrangement. The shared browser runtime is bundled into both native packages and into Studio. The Electron main process, preload and renderer own desktop dialogs, project I/O and the shell. Embedding uses the same editor with host-owned identity, persistence and save acknowledgments. [Architecture](../ARCHITECTURE.md) · [Host contract](../../studio/HOST.md) |
| Projects and history | A `.destudio` retains the native base, visual operations, source, references and revision. The renderer and native host validate edits. The saved, content-addressed journal retains a bounded window around the undo cursor. Recovery checks the stored file identity before replacing it. Test from a **copy** to keep the user's source and prior recovery state. [Persistence](../../studio/project.mjs) · [History format](../../studio/project-history.mjs) |
| Assistant | DiagramEngine owns source-grounded plans, validation, preview, revision checks and explicit Apply. Optional model requests go through the bundled AWGenAI 0.2.0 service and an explicitly configured provider. Its installed provenance identifies AnalyticsWorkstation commit `d079c7c8aa5322aa91fd5f6a33533d5d134d640b`, tree `79f4a762a42efcb45a142d88f69d7f08f475745f`. The renderer receives no provider credentials. Local inference also needs an available service and suitable model weights. Ordinary editing and publication work offline. [AW integration](AW-DUAL-HOST.md) · [Assistant contract](../../studio/AGENT.md) |
| Reconstruction | A pasted or loaded reference is retained. The native pipeline proposes editable objects, renders a draft and evaluates bounded repairs. Region review can adopt a measured outline as an editable polygon. Optional local vision advice and external-agent handoff are separate from deterministic recognition. The user reviews uncertain edges and explicitly adopts a result. [Reconstruction workflow](../../studio/README.md#reconstruct-from-a-reference) |
| Publication | SVG, direct vector PDF and an offline HTML reader use native geometry. PowerPoint uses editable Office shapes and connectors where supported and preserves the original model in its companion data. The final Office witness edited text, moved a group and reattached a connector through close and reopen. PowerPoint edits do not update the embedded original. [PowerPoint contract](../POWERPOINT.md) · [Publication evidence](../qualification/STUDIO-FINAL-RELEASE.md) |
| Motion | The first-party extension operates on the same native objects. It owns timelines, keyframes, playback, constraints and evaluation. Reader/editor controls initialize on demand. MP4 output requires a separately supplied encoder. [Motion boundary](../qualification/MOTION-EXTENSION.md) · [User/API guide](../MOTION.md) |

Backend work may continue on `main`, including typed API usability, layout and routing, serialization, R/Python parity, scientific precision, visual quality, publication and agent workflows. The tag and portable build pin Studio and all shared runtime bytes it ships. Backend work should use independent package installs and the affected backend tests. Updating a shared source file on `main` does not redeploy the Windows application. Keep the pinned release assets, installed directory and shortcuts out of routine backend builds. The browser host remains a supported interface for native consumers. The interactive 3D view authorized on 2026-11-29 is the read-only scene3d viewer in [Authorized change: scene3d viewer (2026-11-29)](#authorized-change-scene3d-viewer-2026-11-29). It is not a change to ProjectScene.

## Qualification and stopped research

The general 8+ release decision remains **HOLD**. Six of thirteen essential dimensions reached 8. Independent Product-Ready 10 certification remains unearned. The numerical scores are frozen at the qualification checkpoint. [Dated release decision](../qualification/STUDIO-FINAL-RELEASE.md) · [16-dimension ledger at qualification](https://github.com/AdrianAntico/DiagramEngine/blob/b89e2881c9112d40a1ac293beb33f57374ee2980/studio/qualification.json)

| Score | Capabilities |
|---|---|
| 8/10 | Native authoring, manual editing, large-diagram usability, publication, R/Python parity, reliability. Motion also scored 8 as an advanced capability. |
| 7/10 | Layout, typography, connector routing, AI authoring, conversational editing, performance and user experience. |
| 6/10 | Unfamiliar image reconstruction and competitive standing. |

Unfamiliar scans recovered 20 of 37 shape locations, two of 33 exact labels and zero of 37 directed links. Three frozen prose requests yielded zero accepted first drafts. Clarification recovered complete topology on some tasks. Dense one-page layouts can still have small type and shared routing corridors. Fresh-process recovery and repeated editing were measured; full-workday use, unaided professional first use, blind editorial review and a separate clean Windows machine remain outstanding. Keep the failed inputs and oracles for future comparative work. The historical Studio backlog is suspended. [Qualification details](../qualification/STUDIO-FINAL-RELEASE.md) · [Historical backlog](../../studio/BACKLOG.md)

## Rebuild and verify

For the offline path, download `REBUILD.md`, `archive-sha256.json`, `installed-files.sha256.json`, `rebuild-frozen.cjs` and both `.tar.gz` build archives from the private release into one folder. Use the SHA-256 values in the signed-in release view to check the downloads. The offline input archive is `diagram-studio-offline-build-inputs.tar.gz`, SHA-256 `da440536b672c60e8c23f75592ed652fab30ac5131f210376a21822a18cf2941`. It contains the build source, exact wheel, locked JavaScript packages, Node 24.18.0 and provider provenance. The preserved Windows archive supplies the installed native interpreters, packages and AWGenAI. The build recreates the browser and Electron bundles from source and compares the result with the full Windows distribution. See `dependency-versions.json` for the 21 Python distributions, 69 R packages and both Windows JavaScript dependency sets. [Offline rebuild instructions](https://github.com/AdrianAntico/DiagramEngine/releases/download/diagram-studio-frozen-2026-11-22/REBUILD.md)

The bounded offline rebuild ran from the archived inputs on Windows x64. All **9,763 files** in the restored application and all **9,763 files** in the rebuilt application matched the installed bytes by SHA-256, with zero missing or additional files. The five regenerated editor/kernel/schema/style/notice assets also matched their paired native copies. The release file `archive-sha256.json` has SHA-256 `a1125db35edbf604aa892f50d466016d8021c31dc4baec3f42eeb555557b2e3b`. This verifies the packaged application and its pinned dependencies on the original workstation. Separate clean-machine acceptance remains open.

For a Windows source build with access to the pinned npm artifacts, use an isolated checkout of the source tag. These commands expect the portable build previously extracted alongside the checkout. They use its matching native runtimes. Change the paths to match the restore location. The destination must be new.

```powershell
git clone --branch diagram-studio-frozen-2026-11-22 --single-branch https://github.com/AdrianAntico/DiagramEngine.git studio-frozen-src
Set-Location studio-frozen-src
git rev-parse HEAD 'HEAD^{tree}'
node studio/build-windows.mjs ..\studio-rebuilt ..\DiagramStudio\resources\runtime
node studio/verify-runtime.mjs ..\studio-rebuilt\resources\runtime ..\studio-rebuilt\resources\app\dist\runtime.js
```

The pinned root and Studio lockfiles control JavaScript dependencies. Use the exact toolchain supplied with the offline build for preserving bytes. The portable folder already contains both interpreters, their installed packages and Electron. Microsoft Office is required for testing actual PowerPoint interaction. Its installation and license are external. Model weights and the optional Motion video encoder are likewise external to this Windows distribution.

The freeze smoke test opened an existing native project in the installed Electron app, added a fifth shape, undid and redid the edit, saved, and reopened the exact state in a second independent process. Its HTML reader reproduced the native document offline. The deck contained five editable shapes, three native connectors and six matching endpoint attachments. Both installed backends independently generated and reopened the diagram and read the other language's native result. For a manual replay, use fresh profile and output directories, open a **copy** of a project, repeat those operations, and inspect the reopened reader and PowerPoint connector targets. For a bounded scripted replay, extract `diagram-studio-freeze-checks.tar.gz` from the private release and follow `smoke/README.md`. The archive includes the exact starting project, drivers and independently inspected outputs. The tagged source also contains `studio/verify-common-workflows.cjs` and `studio/verify-paper-exports.cjs`, which use Playwright and a private temporary profile.

## Evidence and resumption

- Private GitHub holds the source tag, qualification checkpoint, Windows release, runtime dependencies and offline build materials. The workstation freeze evidence is under `%USERPROFILE%\Documents\DiagramEngine-evidence\studio-freeze-2026-11-22`. The `build`, `smoke` and `inventory` directories hold the manifests, installed-workflow transcripts and local worktree preservation respectively.
- The previous qualification is under `%USERPROFILE%\Documents\DiagramEngine-evidence\final-product-closure`. Start with `RELEASE.md` and `acceptance-kit\README.md`. The kit holds 61 hashed files including native examples, blind authoring briefs and oracles, Office evidence and measured outputs.
- Reconciliation covered 285 linked worktrees in two DiagramEngine Git databases. The campaign checkout was clean at the qualification checkpoint. No subsequent application or backend implementation was identified. Historical local work is preserved separately under `inventory`: 204 off-main commit identities (176 confirmed patch-equivalent to published work), four additional reflog-only commits, and 54 tracked edits plus 60 untracked files across 14 older worktrees. Their originals remain in place. Use `inventory/README.md`, `local-experiments.bundle` and `historical-reflog.bundle` from a fresh private clone if recovery is necessary. These local research archives are separate from the remote release.
- On a new **explicit Studio assignment**, fetch the private tag, verify its peeled commit and tree against the table, restore the portable folder and run the frozen smoke workflow first. Create a new worktree from the tag. Review subsequent backend changes with `git log diagram-studio-frozen-2026-11-22..origin/main -- R python js inst schema.json` before selecting any of them. Exercise native projects, both languages, save/reopen and editable export against a separate candidate. Publish any approved successor under a new identity and retain this tag and release.

## Authorized change: scene3d viewer (2026-11-29)

On 2026-11-29 Adrian Antico, the repository owner, authorized this change with: "Go ahead and update it. Seems worthwhile." The scope is a read-only 3D viewer for `.scene3d.json` and DiagramEngine-compiled scene3d HTML, plus the scene3d record in R, Python, and the shared kernel. That authorization is the explicit Studio assignment this document required. It does not cover tags, releases, the Windows distribution, or other repositories.

Four decisions are settled. The view is not editable in Studio. Authoring happens through the Scene3D constructors and Save. Code() regenerates those constructors from a saved record. Export() writes offline HTML for the WebGL view, and SVG, PDF, and editable PowerPoint for the 2D sheets at kinematic rest. There is no projection of a scene into a native 2D diagram. The `DiagramEngineScene3D` record is separate from `ProjectScene`. Studio File > Export still exports the open native project.

The implementation base is `c64f488363c94c2017d6fe3dfb550b50e0fb5aa8`. The scene3d implementation commit is `ae840eaf30e1754ce46fd64dc7c3342803eab9ea` and its tree is `40bd846ed758cce0da1b58de3fd50569fda78f96`.

The tag `diagram-studio-frozen-2026-11-22`, its release, the installed Windows application, and the shortcuts are unchanged.

## Successor: scene3d Windows release (2026-12-05)

This is the Windows successor of the frozen application. It ships the read-only scene3d viewer. The frozen tag, its release, and the installed application at `%LOCALAPPDATA%\Programs\DiagramEngine Studio - Professional Authoring` stay where they are. Do not move that tag or replace that folder. The workstation taskbar pin `Electron.lnk` targets `%LOCALAPPDATA%\Programs\DiagramEngine Studio current\DiagramEngine Studio.exe`. That `current` folder is a directory link to the versioned successor install, so a later build can be selected without pinning the icon again. The Gadwin `DiagramStudio.lnk` pin is a different program and is left alone.

| Identifier | Successor value |
|---|---|
| Annotated source tag | `diagram-studio-scene3d-2026-12-05` |
| Studio manifest | 0.2.0. The packaged `resources\app\package.json` is taken from `studio/package.json`. |
| DiagramEngine packages | 8.0.0. The scene3d record remains `DiagramEngineScene3D` version 1. |
| Runtime | Electron 45.3.2, Chromium 156.0.8078.100, embedded Node 24.22.2, Python 3.12.10, R 4.5.2. These are the frozen interpreters. The DiagramEngine packages inside the portable runtime are reinstalled from this commit so `verify-runtime.mjs` matches the Studio editor asset. |
| Default install folder | `%LOCALAPPDATA%\Programs\DiagramEngine Studio 0.2.0`. `install-studio.cmd` refuses a folder that already exists. |
| Commit used to build the application | `56ef34690bdcf15cde923867e82023da135f336a` |
| Source tree | `3bce7637a4c085abeead4d1a2cac0f53de9fd5b7` |
| Windows distribution | `diagram-studio-scene3d-windows-x64.tar.gz`, SHA-256 `dcf93f4aa47b1388bfd5e342b7ebbc4c0787ec3041706b3d2cb367a80b02ccf7`, 452,050,723 bytes. The top-level directory is `diagram-studio-scene3d`. |
| Offline inputs | `diagram-studio-scene3d-offline-build-inputs.tar.gz`, SHA-256 `44031a6a2cad5068a96af288c02851e62946af7397748afc560a76716205bf23`, 298,330,237 bytes. |

The draft release holds the same kinds of records as the frozen release. `REBUILD.md` is the restore and offline-rebuild procedure. `rebuild-scene3d.cjs` is the driver. `archive-sha256.json` hashes the kit. `installed-files.sha256.json` is the 9,778-file content list. `build-inputs.sha256.json` hashes the files inside the offline archive. `input-provenance.json` records the source, lockfiles, wheel, Node, and AWGenAI provenance. `dependency-versions.json` and `runtime-versions.json` record the interpreters and installed packages. `rebuild-verification.json` is the comparison receipt. `diagram-studio-scene3d-windows-x64-files.sha256.json` is the `release-manifest.mjs` inventory, including byte sizes.

Build on Windows from a clean checkout of the successor tag. Copy the frozen portable `resources\runtime` to a new directory first. Do not write into the frozen install. Reinstall this commit's DiagramEngine wheel and R package into that copy, then use the copy as `RUNTIME`:

```powershell
node studio/build-windows.mjs OUTPUT RUNTIME
node studio/verify-runtime.mjs RUNTIME OUTPUT\resources\app\dist\runtime.js
node studio/release-manifest.mjs OUTPUT SOURCE_SHA RUNTIME_VERSIONS_JSON
node studio/release-manifest.mjs OUTPUT --verify MANIFEST
```

`OUTPUT` must be a new directory. Two such builds matched on all 9,778 file SHA-256 values. Archives of those trees, ustar with member mtime `2026-12-05 00:00:00` and `gzip:!timestamp`, have the digest above. The offline driver then restored those 9,778 files with no differences and rebuilt them from the archived inputs with no differences. Nine native assets matched across `inst/assets`, the Python package, and the R package, including `scene3d-runtime.js`, `scene3d.css`, `scene3d-shell.html`, and `scene3d.schema.json`. The release is a draft. This note does not move the successor tag or the frozen tag.

On main after that draft, an unloaded mesh is a quiet reserved volume of its bounds, drawn in the part material with a thin edge. The bytes in tag `diagram-studio-scene3d-2026-12-05` still draw that volume as a solid box. This paragraph does not edit that draft.

## Later assignment: editing a scene3d record (2026-12-06)

The 2026-11-29 authorization above is the read-only viewer. A later assignment lets Diagram Studio edit a `.scene3d.json` file in the 3D view: select, move, rotate, scale, properties, and undo. The saved file is the same `DiagramEngineScene3D` record. Compiled HTML stays read-only. `ProjectScene` and File > Export stay on the native project. This paragraph does not move tag `diagram-studio-frozen-2026-11-22` or tag `diagram-studio-scene3d-2026-12-05`, and it does not replace Professional Authoring.
