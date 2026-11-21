# Review a GitHub Actions workflow

Import one prepared workflow file to inspect its declared job dependencies. Each editable node represents a job. A directed connection leads from a prerequisite to the job that lists it in `needs`. Literal job-level `uses` calls are separate dashed connections to opaque workflow references. DiagramEngine preserves the original call text and ref on each connection. The same reusable workflow can be called at different refs. [Workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax), [reusable workflows](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows)

Install the Python package with its `workflows` extra to read YAML. The R API uses the same installed importer. Set `DIAGRAMENGINE_PYTHON` to that Python interpreter if your R installation uses another executable by default.

```python
from diagramengine import ImportGitHubWorkflow, Save

workflow = ImportGitHubWorkflow(".github/workflows/release.yml", jobs=["publish"])
Save(workflow, "release.diagram.json")
```

```r
library(DiagramEngine)

workflow <- ImportGitHubWorkflow(".github/workflows/release.yml", jobs = "publish")
Save(workflow, "release.diagram.json")
```

`publish` is an example job ID. Omit `jobs` for the whole workflow, or select the exact IDs of the jobs you want to review. The selection includes every transitive prerequisite. Triggers appear as event names. Jobs record declared names, literal runner labels and groups where available, and the presence of a condition. The native diagram records the SHA-256 of the supplied bytes and source pointers for jobs and exact declarations. Its retained model supports editing, code generation and export.

The input is a single local UTF-8 YAML file of up to 2 MiB, with up to 256 jobs and 1,600 declared prerequisite links. The importer refuses duplicate or unknown prerequisites, dependency cycles, and ambiguous or dynamic reusable call references. Runtime expressions, matrix expansion, conditions, step actions, secrets, input values, trigger filters and called workflow contents are outside the projection. The importer neither executes jobs nor follows local or remote calls.

## Review the next revision

Use `publish-source` to deliver the native source, editable publication, linked HTML reader and rendered review. Use the `preview` extra and headless Chrome for rendered review, and the `slides` extra with `--powerpoint`.

```text
python -m diagramengine --workspace . import-github-workflow .github/workflows/release.yml release.diagram.json --job publish
python -m diagramengine --workspace . publish-source .github/workflows/release.yml release-review --select publish --channel chrome --powerpoint
python -m diagramengine --workspace . publish-source next/.github/workflows/release.yml release-next --select publish --previous release-review/publication.diagram.json --reviewed release-edited.diagram.json --channel chrome
```

For MCP, use `diagram_import_github_workflow` with `path` and optional `jobs`. Set `output` for a compact receipt with the saved native path and source counts. Use `diagram_publish_source` with `source`, `output` and optional `selection` for delivery and refresh. Use `source_kind="github-actions"` in Python or MCP or `--source-kind github-actions` in the CLI for a workflow outside `.github/workflows/` whose filename is other than `github-actions.yml` or `github-actions.yaml`.

Studio lists prepared workflows under `.github/workflows/` in **File → Open repository**. Use **Review updated manifest** in the saved Studio project to review and apply changes as one revision. Use the same workflow filename and job selection at every revision. Stable job IDs come from the workflow filename and job identifier. Choose successive versions of the same workflow. A matching filename and job identifier can also occur in unrelated repositories. Source review exposes conflicts and keeps the earlier edition available. [File-first publishing and refresh](SOURCE-HIERARCHY.md#publish-directly-from-a-local-source)
