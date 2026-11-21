# Diagram Kubernetes declarations

Open a prepared local manifest to trace declared Ingress backends, Service selector matches against Pod labels or workload templates, and literal references to ServiceAccounts, configuration or secrets, claims, and autoscaler targets. Every retained connector carries the exact manifest field and relevant selector or backend port. Open the source observations to review references outside the supplied manifest and unsupported resource kinds.

```python
from diagramengine import Arrange, Export, ImportKubernetes, Save

source = ImportKubernetes("kubernetes.yaml", ["default"])
diagram = Arrange(source)
Save(diagram, "resources.diagram.json")
Export(diagram, "resources.html", mode="reader")
```

```r
library(DiagramEngine)

source <- ImportKubernetes("kubernetes.yaml", "default")
diagram <- Arrange(source)
Save(diagram, "resources.diagram.json")
Export(diagram, "resources.html", mode = "reader")
```

YAML uses `diagramengine[kubernetes]`. In R, set `DIAGRAMENGINE_PYTHON` to that interpreter when needed. JSON uses the Python standard library. After import, ordinary R editing, code generation, Save/Open and PowerPoint export use the native diagram.

## Publish and refresh

```powershell
python -m diagramengine --workspace . publish-source first.yaml first-edition --source-kind kubernetes --select default --powerpoint --vector --code --evidence --channel chrome
python -m diagramengine --workspace . publish-source next.yaml next-edition --source-kind kubernetes --select default --previous first-edition/publication.diagram.json --powerpoint --code --channel chrome
```

The result includes a compact delivery receipt, the native original and book, a linked reader, and the full rendered review. Pass a separately edited original with `--reviewed` to carry eligible human edits into a new edition. For conflicting edits, review the source and diagram together and use the generated reconciliation choices. Each refresh keeps the same namespace selection and must share at least one workload, Service or Ingress identity with the prior publication. Use successive manifests of the same system. Local resource names do not identify a live cluster.

The CLI `import-kubernetes INPUT OUTPUT` accepts repeated `--namespace` flags. MCP offers `diagram_import_kubernetes` and `diagram_publish_source` with workspace-relative paths. In Studio, open a conventional `kubernetes.yaml`, `kubernetes.yml`, `kubernetes.json`, or `kubernetes-manifests.yaml` or `.yml`. For a selected scope, open the published native original. **Review updated manifest** uses the same compatibility check for a single native draft and previews the changes before applying. Studio can review a first layout without changing the manifest.

## Interpreting the graph

- The importer reads one UTF-8 file up to 4 MiB, including a YAML document stream, a JSON object or a Kubernetes `v1/List`. It handles up to 512 supported resources and 2,500 relationship field occurrences. Duplicate identities and ambiguous supported declarations refuse with a diagnostic.
- Resource identities use namespace, kind and name. Relationship identities use source, target and declared relationship type. Reordering documents preserves both. The source digest binds the exact bytes; field pointers describe the current resource record.
- Selectors require all supplied label matches in the same namespace. Ingress connectors require a supplied same-namespace Service and a declared port. Workload image names and Service port metadata remain inspectable.
- Environment values, ConfigMap contents and Secret contents are excluded. The importer does not contact a cluster, run Helm, resolve network access, or infer traffic from host strings. Unmatched declarations remain observations. [Kubernetes Services](https://kubernetes.io/docs/concepts/services-networking/service/) · [Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/) · [Volumes](https://kubernetes.io/docs/concepts/storage/volumes/)
