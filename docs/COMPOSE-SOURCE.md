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

## Public source verification

The installed Python workflow read the published Apache Airflow 3.1.5 Compose file and a pinned Docker Example Voting App Compose file. It generated candidates, rendered both at 1440 by 900 in Chrome, selected a measured improvement, and published the exact reviewed native diagram without manual diagram edits. [Airflow 3.1.5 manifest](https://airflow.apache.org/docs/apache-airflow/3.1.5/docker-compose.yaml) · [Docker Example Voting App manifest](https://github.com/dockersamples/example-voting-app/blob/63e9150ca17af4ed05880d4245e486481f73fcb4/docker-compose.yml)

| View | Services / relationships | Smallest fitted label | Crossing pairs | Shared channels |
| --- | ---: | ---: | ---: | --- |
| Airflow overview | 10 / 23 | 12.14 px | 51 before and after | 94 to 1, including related edges |
| Airflow worker prerequisites | 5 / 9 | 12.39 to 26.23 px | 7 to 3 | 2 to 0 unrelated pairs |
| Voting app overview | 6 / 5 | 17.49 px | 0 before and after | 3 to 0, including related edges |

The full Airflow overview still benefits from a focused worker view. Its distant captions dropped from five to one. The worker view retains two distant captions despite the larger text and lower crossing count. All three delivered renders had visible node text, no clipped or covered labels, and zero obstacle contacts. Generated R and Python reconstructed the native values exactly. Both PowerPoint implementations exported matching slide structures with all named shapes, captions and attached connectors. The reviewed PDF has selectable node text.

![Airflow worker prerequisite view rendered from the installed native engine](qualification/agent-first/compose-airflow-worker.png)

To reproduce the evidence, save the pinned files as `airflow-3.1.5.yaml` and `example-voting-app.yml` in one directory and run `python tools/verify_compose_source_workflow.py INPUT_DIRECTORY NEW_OUTPUT_DIRECTORY`. The driver checks both source digests and requires the installed preview, reconstruction and slides extras.
