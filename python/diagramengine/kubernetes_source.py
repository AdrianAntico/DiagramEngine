"""Read declared Kubernetes relationships from prepared YAML and JSON."""

from collections import defaultdict
from dataclasses import dataclass
from hashlib import sha256
import json
from pathlib import Path
import re
import stat

from . import Diagram, Edge, Node, _fail
from .compose_source import _Input, _pointer
from .params import EdgeParams, EdgeStyleParams, LayoutParams, NodeParams, NodeStyleParams, ThemeParams


_MAX_BYTES = 4 * 1024 * 1024
_MAX_RECORDS = 512
_MAX_DECLARATIONS = 2500
_DNS = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\Z")
_POD_SPEC = {
    "Pod": ("spec",),
    **dict.fromkeys(("Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Job"), ("spec", "template", "spec")),
    "CronJob": ("spec", "jobTemplate", "spec", "template", "spec"),
}
_REFRESH_KINDS = (*_POD_SPEC, "Service", "Ingress")
_APIS = {
    **dict.fromkeys(("Namespace", "Pod", "Service", "ConfigMap", "Secret", "ServiceAccount",
                     "PersistentVolumeClaim"), ("v1",)),
    **dict.fromkeys(("Deployment", "StatefulSet", "DaemonSet", "ReplicaSet"), ("apps/v1",)),
    "Job": ("batch/v1",), "CronJob": ("batch/v1",),
    "Ingress": ("networking.k8s.io/v1",),
    "HorizontalPodAutoscaler": ("autoscaling/v1", "autoscaling/v2"),
}
_ROLE = {
    **dict.fromkeys(_POD_SPEC, "workload"), "Service": "service", "Ingress": "entry",
    "ConfigMap": "configuration", "Secret": "configuration", "ServiceAccount": "identity",
    "PersistentVolumeClaim": "storage", "HorizontalPodAutoscaler": "controller",
}
_NODE_COLORS = {
    "entry": ("#59447A", "#C8AFFB"), "service": ("#194A59", "#64D1DA"),
    "workload": ("#234867", "#88B6EA"), "configuration": ("#40465E", "#BAC1E3"),
    "identity": ("#383F52", "#B3C1DC"), "storage": ("#5F4830", "#EBBC83"),
    "controller": ("#35504B", "#A1D4BA"), "namespace": ("#303E50", "#A6BBC9"),
}
_LINK_STYLE = {
    "routes": ("routes", "#D5B8FF", "solid"), "selects": ("selects", "#80DCE6", "solid"),
    "account": ("account", "#A3B6D0", "dashed"), "config": ("configuration", "#BDC1F3", "dashed"),
    "storage": ("storage", "#EBC894", "solid"), "scales": ("scales", "#B0E0C0", "dotted"),
}


def _require_compatible_kubernetes(prior, incoming):
    info = prior["metadata"].get("source")
    if (not isinstance(info, dict) or info.get("format") != "kubernetes-manifest" or
            info.get("namespaces") != incoming["metadata"]["source"]["namespaces"]):
        _fail("Refresh Kubernetes with an earlier Kubernetes source using the same namespace selection")

    def tracked_resources(diagram):
        return {node["id"] for node in diagram["nodes"]
                if isinstance(record := node["metadata"].get("source"), dict) and
                record.get("kind") in _REFRESH_KINDS}

    if not tracked_resources(prior) & tracked_resources(incoming):
        _fail("No shared Kubernetes workload, Service or Ingress identifies this as a compatible refresh")


def _name(value, *, maximum=253):
    return isinstance(value, str) and len(value) <= maximum and _DNS.fullmatch(value) is not None


def _identity(*parts):
    encoded = json.dumps(parts, ensure_ascii=True, separators=(",", ":")).encode("ascii")
    return "kubernetes:" + sha256(encoded).hexdigest()


@dataclass(frozen=True)
class _Resource:
    namespace: str | None
    kind: str
    name: str
    version: str
    root: object

    @property
    def key(self):
        return (self.namespace or "", self.kind, self.name)

    @property
    def identity(self):
        return _identity("resource", *self.key)

    @property
    def reference(self):
        return {"namespace": self.namespace, "kind": self.kind, "name": self.name}


class _Bundle:
    def __init__(self, syntax):
        self.syntax = syntax
        self.resources = {}
        self.observations = []
        self.edges = defaultdict(list)
        self.declaration_count = 0

    def fields(self, node):
        if node is None:
            return {}
        values = self.syntax.mapping(node)
        if values is None:
            _fail("Expected a mapping in a supported Kubernetes field")
        return {name: entry.value for name, entry in values.items()}

    def items(self, node):
        if node is None:
            return []
        values = self.syntax.sequence(node)
        if values is None:
            _fail("Expected a list in a supported Kubernetes field")
        return [entry.value for entry in values]

    def at(self, node, *parts):
        for name in parts:
            node = self.fields(node).get(name)
            if node is None:
                break
        return node

    def value(self, node, *parts):
        return self.syntax.scalar(self.at(node, *parts))

    def observe(self, reason, resource=None, path=None, **facts):
        if len(self.observations) >= _MAX_DECLARATIONS:
            _fail("Kubernetes source exceeds the review observation limit")
        record = {"reason": reason, **facts}
        if resource is not None:
            record["resource"] = resource.reference
        if path is not None:
            record["field"] = _pointer(path)
        self.observations.append(record)

    def record(self, origin, target, role, path, **facts):
        self.declaration_count += 1
        if self.declaration_count > _MAX_DECLARATIONS:
            _fail("Kubernetes source exceeds the relationship limit. Select fewer namespaces.")
        self.edges[origin.key, target.key, role].append({"kind": role, "field": _pointer(path), **facts})

    def resolve(self, origin, kind, name, path):
        if not _name(name):
            _fail("A supported Kubernetes reference needs a literal resource name")
        target = self.resources.get((origin.namespace or "", kind, name))
        if target is None:
            self.observe("reference_not_supplied", origin, path, targetKind=kind, targetName=name)
        return target

    def collect(self):
        def add(item, list_item=False):
            values = self.fields(item)
            version = self.syntax.scalar(values.get("apiVersion"))
            kind = self.syntax.scalar(values.get("kind"))
            if version == "v1" and kind == "List" and not list_item:
                for element in self.items(values.get("items")):
                    add(element, True)
                return
            if not all(isinstance(value, str) and 0 < len(value) <= 120 and value.isprintable()
                       for value in (version, kind)):
                _fail("Each Kubernetes object needs a literal apiVersion and kind")
            name = self.value(item, "metadata", "name")
            if version not in _APIS.get(kind, ()):
                self.observe("unsupported_resource", apiVersion=version, kind=kind,
                             **({"name": name} if _name(name) else {}))
                return
            namespace_entry = self.at(item, "metadata", "namespace")
            namespace = self.syntax.scalar(namespace_entry) if namespace_entry is not None else "default"
            if not _name(name) or not _name(namespace, maximum=63) or "." in namespace:
                _fail("Use DNS resource names and literal Kubernetes namespaces")
            if kind == "Namespace":
                if namespace_entry is not None or not _name(name, maximum=63) or "." in name:
                    _fail("A Kubernetes Namespace needs a DNS label and has cluster scope")
                namespace = None
            resource = _Resource(namespace, kind, name, version, item)
            if resource.key in self.resources:
                _fail("Duplicate Kubernetes resource identity: " + "/".join(resource.key))
            if len(self.resources) >= _MAX_RECORDS:
                _fail("Kubernetes manifest exceeds 512 supported resources")
            self.resources[resource.key] = resource

        for document in self.syntax.root:
            if document is not None and (self.syntax.scalar(document) != "" or getattr(document, "style", None)):
                add(document)


def _labels(bundle, node):
    fields = {key: bundle.syntax.scalar(value) for key, value in bundle.fields(node).items()}
    if len(fields) > 64 or any(not isinstance(value, str) or len(value) > 63 for value in fields.values()):
        _fail("Kubernetes selectors and Pod labels need at most 64 literal string values")
    return fields


def _workloads(bundle, resources):
    pods, index = {}, defaultdict(set)
    for resource in resources:
        if resource.kind not in _POD_SPEC:
            continue
        prefix = _POD_SPEC[resource.kind]
        labels_path = ("metadata", "labels") if resource.kind == "Pod" else (*prefix[:-1], "metadata", "labels")
        labels = _labels(bundle, bundle.at(resource.root, *labels_path))
        pods[resource.key] = bundle.at(resource.root, *prefix)
        for key, value in labels.items():
            index[resource.namespace, key, value].add(resource.key)
    return pods, index


def _service(bundle, resource, index):
    path = ("spec", "selector")
    service_type = bundle.value(resource.root, "spec", "type")
    selector = _labels(bundle, bundle.at(resource.root, *path))
    if service_type == "ExternalName" or not selector:
        bundle.observe("service_has_no_local_selector", resource, path)
        return
    matches = [index.get((resource.namespace, key, value), set()) for key, value in selector.items()]
    targets = set.intersection(*sorted(matches, key=len))
    if not targets:
        bundle.observe("selector_has_no_supplied_workload", resource, path, selector=selector)
    for target in sorted(targets):
        bundle.record(resource, bundle.resources[target], "selects", path, selector=selector)


def _service_ports(bundle, resource):
    ports = []
    for port in bundle.items(bundle.at(resource.root, "spec", "ports")):
        number = bundle.value(port, "port")
        name = bundle.value(port, "name")
        target = bundle.value(port, "targetPort")
        if type(number) is not int or not 1 <= number <= 65535:
            _fail("A supported Kubernetes Service port needs an integer from 1 to 65535")
        if name is not None and not _name(name, maximum=63):
            _fail("A Kubernetes Service port name needs a literal name")
        protocol = bundle.value(port, "protocol")
        if bundle.at(port, "protocol") is None:
            protocol = "TCP"
        if protocol not in ("TCP", "UDP", "SCTP"):
            _fail("A Kubernetes Service port protocol must be TCP, UDP or SCTP")
        row = {"port": number, "protocol": protocol}
        if name is not None:
            row["name"] = name
        if bundle.at(port, "targetPort") is not None:
            if not (type(target) is int and 1 <= target <= 65535 or _name(target, maximum=63)):
                _fail("A Kubernetes targetPort needs a literal port name or number")
            row["targetPort"] = target
        ports.append(row)
    return ports


def _ingress(bundle, resource, ports):
    def route(backend, path):
        service = bundle.at(backend, "service")
        if service is None:
            bundle.observe("unsupported_ingress_backend", resource, path)
            return
        path = (*path, "service")
        target = bundle.resolve(resource, "Service", bundle.value(service, "name"), (*path, "name"))
        if target is None:
            return
        named = bundle.value(service, "port", "name")
        number = bundle.value(service, "port", "number")
        if not ((_name(named, maximum=63) and number is None) or
                (named is None and type(number) is int and 1 <= number <= 65535)):
            _fail("A Kubernetes Ingress backend needs one Service port name or number")
        if not any((type(number) is int and row["port"] == number) or
                   (named is not None and row.get("name") == named) for row in ports[target.key]):
            bundle.observe("ingress_port_not_supplied", resource, (*path, "port"), target=target.reference)
            return
        bundle.record(resource, target, "routes", path,
                      servicePort={"name": named} if named is not None else {"number": number})

    root = resource.root
    default = bundle.at(root, "spec", "defaultBackend")
    if default is not None:
        route(default, ("spec", "defaultBackend"))
    for i, rule in enumerate(bundle.items(bundle.at(root, "spec", "rules"))):
        for j, request in enumerate(bundle.items(bundle.at(rule, "http", "paths"))):
            route(bundle.at(request, "backend"), ("spec", "rules", i, "http", "paths", j, "backend"))


def _pod_references(bundle, resource, pod):
    prefix = _POD_SPEC[resource.kind]

    def observe_reference(node, field, kind, key, role, path):
        reference = bundle.at(node, field)
        if reference is not None:
            bind(kind, bundle.value(reference, key), role, (*path, field, key))

    def bind(kind, name, role, path):
        target = bundle.resolve(resource, kind, name, path)
        if target is not None:
            bundle.record(resource, target, role, path)

    account = bundle.at(pod, "serviceAccountName")
    if account is not None:
        bind("ServiceAccount", bundle.syntax.scalar(account), "account", (*prefix, "serviceAccountName"))
    for i, value in enumerate(bundle.items(bundle.at(pod, "imagePullSecrets"))):
        bind("Secret", bundle.value(value, "name"), "config", (*prefix, "imagePullSecrets", i, "name"))
    for i, volume in enumerate(bundle.items(bundle.at(pod, "volumes"))):
        path = (*prefix, "volumes", i)
        observe_reference(volume, "configMap", "ConfigMap", "name", "config", path)
        observe_reference(volume, "secret", "Secret", "secretName", "config", path)
        observe_reference(volume, "persistentVolumeClaim", "PersistentVolumeClaim", "claimName", "storage", path)
        for j, projection in enumerate(bundle.items(bundle.at(volume, "projected", "sources"))):
            projected = (*path, "projected", "sources", j)
            observe_reference(projection, "configMap", "ConfigMap", "name", "config", projected)
            observe_reference(projection, "secret", "Secret", "name", "config", projected)
    images = []
    for group in ("containers", "initContainers"):
        for i, container in enumerate(bundle.items(bundle.at(pod, group))):
            path = (*prefix, group, i)
            image = bundle.value(container, "image")
            if isinstance(image, str) and 0 < len(image) <= 512 and image.isprintable():
                images.append(image)
            for j, env in enumerate(bundle.items(bundle.at(container, "envFrom"))):
                observe_reference(env, "configMapRef", "ConfigMap", "name", "config", (*path, "envFrom", j))
                observe_reference(env, "secretRef", "Secret", "name", "config", (*path, "envFrom", j))
            for j, env in enumerate(bundle.items(bundle.at(container, "env"))):
                source = bundle.at(env, "valueFrom")
                observe_reference(source, "configMapKeyRef", "ConfigMap", "name", "config", (*path, "env", j, "valueFrom"))
                observe_reference(source, "secretKeyRef", "Secret", "name", "config", (*path, "env", j, "valueFrom"))
    return images


def _node(resource, images, ports):
    role = _ROLE.get(resource.kind, "namespace")
    fill, accent = _NODE_COLORS[role]
    metadata = {"source": {**resource.reference, "apiVersion": resource.version}, "role": role}
    if images:
        metadata["images"] = images
    if ports:
        metadata["servicePorts"] = ports
    descriptor = resource.kind
    if resource.namespace not in (None, "default"):
        descriptor = f"{resource.kind} / {resource.namespace}"
    label_width = max(len(resource.name), len(descriptor))
    return Node(
        resource.identity, f"{resource.name}\n{descriptor}",
        NodeParams=NodeParams(width=max(196, min(680, label_width * 11 + 48)),
                              height=80 + (label_width // 51) * 22),
        NodeStyleParams=NodeStyleParams(fill=fill, fill_end="#202B42", border_color=accent,
                                       color="#F3F7FB", font_size=16, shadow=False),
        metadata=metadata,
    )


def ImportKubernetes(path: str | Path, namespaces: list[str] | tuple[str, ...] | None = None,
                     *, id: str | int = "kubernetes-manifests", title: str | None = None) -> dict:
    """Diagram local prepared Kubernetes declarations, with no cluster calls.

    Select exact namespaces when needed. Edges carry evidence for the named
    references or Service selector matches in the supplied resources.
    """
    source = Path(path)
    if (str(source).startswith(("//", "\\\\")) or source.suffix.lower() not in {".yaml", ".yml", ".json"}):
        _fail("Choose a prepared local Kubernetes YAML or JSON file")
    if namespaces is not None and (not isinstance(namespaces, (list, tuple)) or not 1 <= len(namespaces) <= 64 or
            any(not _name(value, maximum=63) or "." in value for value in namespaces) or
            len(set(namespaces)) != len(namespaces)):
        _fail("Choose up to 64 distinct literal Kubernetes namespaces")
    try:
        if not stat.S_ISREG(source.lstat().st_mode):
            _fail("Choose a regular Kubernetes manifest file")
        with source.open("rb") as stream:
            payload = stream.read(_MAX_BYTES + 1)
    except OSError:
        _fail("Choose a readable Kubernetes manifest file")
    if len(payload) > _MAX_BYTES:
        _fail("Kubernetes manifest exceeds the 4 MiB input limit")
    try:
        text = payload.decode("utf-8-sig")
    except UnicodeDecodeError:
        _fail("Use a UTF-8 Kubernetes manifest")
    syntax = _Input(text, source.suffix.lower() == ".json", subject="Kubernetes", stream=True)
    bundle = _Bundle(syntax)
    bundle.collect()
    declared = {resource.namespace or resource.name for resource in bundle.resources.values()}
    if namespaces is not None and not set(namespaces) <= declared:
        _fail("Select Kubernetes namespaces present in the supplied manifest")
    resources = [resource for _, resource in sorted(bundle.resources.items())
                 if namespaces is None or (resource.namespace or resource.name) in namespaces]
    if not resources:
        _fail("The file contains no supported Kubernetes resources")
    pods, index = _workloads(bundle, resources)
    ports = {item.key: _service_ports(bundle, item) for item in resources if item.kind == "Service"}
    images = {}
    for resource in resources:
        if resource.key in pods:
            images[resource.key] = _pod_references(bundle, resource, pods[resource.key])
        elif resource.kind == "Service":
            _service(bundle, resource, index)
        elif resource.kind == "Ingress":
            _ingress(bundle, resource, ports)
        elif resource.kind == "HorizontalPodAutoscaler":
            path = ("spec", "scaleTargetRef")
            version = bundle.value(resource.root, *path, "apiVersion")
            kind = bundle.value(resource.root, *path, "kind")
            if isinstance(kind, str) and kind in _POD_SPEC and version in _APIS[kind]:
                target = bundle.resolve(resource, kind, bundle.value(resource.root, *path, "name"), (*path, "name"))
                if target is not None:
                    bundle.record(resource, target, "scales", path)
            else:
                bundle.observe("unsupported_autoscaler_target", resource, path)
    nodes = [_node(item, images.get(item.key), ports.get(item.key)) for item in resources]
    edges = []
    for (origin, target, role), declarations in sorted(bundle.edges.items()):
        label, color, dash = _LINK_STYLE[role]
        edges.append(Edge(
            _identity("relationship", *origin, *target, role), _identity("resource", *origin),
            _identity("resource", *target), label=label,
            EdgeParams=EdgeParams(routing="orthogonal", arrow_size=8),
            EdgeStyleParams=EdgeStyleParams(color=color, dash=dash, font_size=12),
            metadata={"evidence_status": "declared", "relationship": role, "declarations": declarations},
        ))
    metadata = {"source": {"format": "kubernetes-manifest", "sha256": sha256(payload).hexdigest(),
                           "namespaces": sorted(namespaces) if namespaces is not None else None,
                           "declaredResources": len(bundle.resources), "selectedResources": len(resources),
                           "observations": bundle.observations}}
    return Diagram(nodes, edges, id=id, title=title if title is not None else "Kubernetes declarations",
                   LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", gap=30, rank_gap=110),
                   ThemeParams=ThemeParams(mode="ink", background="#111A2B", accent="#7ACAD6"),
                   metadata=metadata)
