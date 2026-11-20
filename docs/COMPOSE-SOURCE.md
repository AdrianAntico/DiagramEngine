# Compose service declarations to editable diagrams

Use `ImportCompose()` to see the service relationships in a local Compose file. The reader accepts JSON without an extra package. Install `diagramengine[compose]` to read YAML, including local YAML anchors and merged mappings.

```python
from diagramengine import Arrange, Export, ImportCompose, Save

source = ImportCompose("compose.yaml", title="Declared service relationships")
diagram = Arrange(source)
Save(diagram, "services.diagram.json")
Export(diagram, "services.html", mode="reader")
```

An arrow runs from the service that declares a relationship to the service it references. A solid line represents at least one required declaration. A dashed line represents only declarations that set `required: false`. A readiness caption distinguishes a healthy or completed dependency where the declarations share that condition. Inspect the connector to see every declaration between the same pair.

- **Startup dependencies** include short and long `depends_on` forms. The diagram records the condition, required flag, restart flag, and the option names explicitly present.
- **Other service references** include `links`, `volumes_from`, and literal `service:NAME` references in `network_mode`, `ipc`, and `pid`. Link aliases and volume access modes stay with their declarations.
- **Review evidence** includes the source SHA-256, logical pointers for nodes and relationships, and the original declaration line in YAML. A pointer can refer to an effective field inherited from a YAML anchor. Its source line locates the original declaration.
- **Focused views** use `services=["web", "db"]` to select the nodes. References from those nodes to excluded services stay in their review metadata. Profiles remain visible as declared metadata, independent of which profiles might be active in a deployment.

The adapter reads a single local document of up to 4 MiB and up to 128 selected services. The graph reports unresolved service names, interpolated references, invalid relationship options, unsupported tags in relevant fields, and references to external containers. Cross-file includes, `extends`, jobs, and external links remain explicit review records. The diagram describes declared references in the selected file. Runtime health, actual traffic, implicit links through shared networks, and deployment state are outside that evidence. No Docker daemon, environment variables, environment files, external files or image registries are consulted. Command, image and environment values are omitted from the diagram. [Compose service specification](https://compose-spec.github.io/compose-spec/05-services.html) · [Compose startup order](https://docs.docker.com/compose/how-tos/startup-order/)

```powershell
python -m diagramengine --workspace . import-compose compose.yaml services.diagram.json --service web --service db
```

Use `diagram_import_compose` from MCP with the same local file and optional service selection. The graph uses ordinary native IDs, so you can arrange it, apply a design system, render and inspect publication proposals, or reconcile compatible canvas edits with a changed source file. The YAML/JSON intake runs in Python. R can open the saved native diagram, inspect and change it, execute the generated R reconstruction, or export its editable PowerPoint.
