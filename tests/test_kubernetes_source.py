"""Literal source topology, stable identities, and bounded refusal behavior."""

import json

import pytest

from diagramengine import ComposePublication, Discover, ImportKubernetes, Save
from diagramengine.source_workflow import _kubernetes_prior, _read_source


def object_(kind, name, namespace="shop", version="v1", **options):
    return {"apiVersion": version, "kind": kind, "metadata": {"name": name, "namespace": namespace}, **options}


def deployment(name, labels, namespace="shop", **pod):
    return object_("Deployment", name, namespace, "apps/v1", spec={
        "template": {"metadata": {"labels": labels}, "spec": pod},
    })


def manifest(path, items):
    path.write_text(json.dumps({"apiVersion": "v1", "kind": "List", "items": items}), encoding="utf-8")
    return path


def inspect_edges(diagram):
    keys = {node["id"]: (node["metadata"]["source"]["namespace"], node["metadata"]["source"]["kind"],
                         node["metadata"]["source"]["name"]) for node in diagram["nodes"]}
    return {(keys[edge["source"]], keys[edge["target"]], edge["metadata"]["relationship"]): edge
            for edge in diagram["edges"]}


def test_literal_relationships_and_scope(tmp_path):
    items = [
        object_("Service", "billing", spec={"selector": {"app": "billing", "tier": "api"},
                                           "ports": [{"name": "web", "port": 80, "targetPort": 8080}]}),
        deployment("primary", {"app": "billing", "tier": "api"},
                   serviceAccountName="runner", volumes=[{"persistentVolumeClaim": {"claimName": "ledger"}}],
                   containers=[{"image": "example.test/billing:v2", "env": [{"value": "CACHE_HOST"},
                                 {"valueFrom": {"secretKeyRef": {"name": "tokens", "key": "password"}}}]}]),
        deployment("partial", {"app": "billing", "tier": "frontend"}),
        deployment("shadow", {"app": "billing", "tier": "api"}, namespace="sandbox"),
        object_("PersistentVolumeClaim", "ledger"),
        object_("ServiceAccount", "runner"),
        object_("Secret", "tokens", data={"password": "PRIVATE-BYTES-NEVER-COPY"}),
        object_("Ingress", "gateway", version="networking.k8s.io/v1", spec={
            "rules": [{"http": {"paths": [{"backend": {"service": {"name": "billing", "port": {"name": "web"}}}},
                                         {"backend": {"service": {"name": "billing", "port": {"number": 81}}}},
                                         {"backend": {"service": {"name": "foreign", "port": {"number": 80}}}}]}}],
        }),
        object_("Service", "foreign", "sandbox"),
    ]
    path = manifest(tmp_path / "kubernetes.json", items)
    assert "ImportKubernetes" in Discover()
    kind, diagram = _read_source(path, "auto", ["shop"])
    assert kind == "kubernetes"
    edges = inspect_edges(diagram)
    primary = ("shop", "Deployment", "primary")
    service = ("shop", "Service", "billing")
    gateway = ("shop", "Ingress", "gateway")
    assert set(edges) == {
        (service, primary, "selects"), (primary, ("shop", "PersistentVolumeClaim", "ledger"), "storage"),
        (primary, ("shop", "ServiceAccount", "runner"), "account"),
        (primary, ("shop", "Secret", "tokens"), "config"), (gateway, service, "routes"),
    }
    assert edges[gateway, service, "routes"]["metadata"]["declarations"] == [{
        "kind": "routes", "field": "/spec/rules/0/http/paths/0/backend/service", "servicePort": {"name": "web"},
    }]
    assert {observation["reason"] for observation in diagram["metadata"]["source"]["observations"]} == {
        "ingress_port_not_supplied", "reference_not_supplied",
    }
    assert not {"PRIVATE-BYTES-NEVER-COPY", "CACHE_HOST"} & set(json.dumps(diagram).split('"'))
    result = ImportKubernetes(manifest(path, list(reversed(items))), ["shop"])
    assert result["nodes"] == diagram["nodes"] and result["edges"] == diagram["edges"]
    assert result["metadata"]["source"]["sha256"] != diagram["metadata"]["source"]["sha256"]


def test_yaml_document_stream_preserves_port_types(tmp_path):
    pytest.importorskip("yaml")
    path = tmp_path / "kubernetes.yaml"
    path.write_text("""
---
# An intentionally empty document.
---
apiVersion: v1
kind: Service
metadata: {name: billing}
spec: {selector: {app: 'true'}, ports: [{port: 80, targetPort: http}]}
---
apiVersion: v1
kind: Pod
metadata: {name: primary, labels: {app: 'true'}}
spec: {containers: [{name: api, image: 'example.test/billing:v2'}]}
""", encoding="utf-8")
    diagram = ImportKubernetes(path)
    assert len(diagram["edges"]) == 1
    assert diagram["nodes"][-1]["metadata"]["servicePorts"] == [{"port": 80, "protocol": "TCP", "targetPort": "http"}]
    path.write_text(path.read_text("utf-8").replace("port: 80", 'port: "80"'), encoding="utf-8")
    with pytest.raises(ValueError, match="needs an integer"):
        ImportKubernetes(path)


def test_refusals_and_prior_scope(tmp_path):
    path = tmp_path / "kubernetes.json"
    primary = deployment("primary", {"app": "billing"})
    with pytest.raises(ValueError, match="Duplicate Kubernetes resource"):
        ImportKubernetes(manifest(path, [primary, primary]))
    with pytest.raises(ValueError, match="namespaces present"):
        ImportKubernetes(manifest(path, [primary]), ["sandbox"])
    baseline = ImportKubernetes(manifest(path, [primary]), ["shop"])
    previous = tmp_path / "prior.diagram.json"
    Save(ComposePublication(baseline), previous)
    assert _kubernetes_prior(previous, baseline)["pages"][-1] == baseline
    with pytest.raises(ValueError, match="same namespace selection"):
        _kubernetes_prior(previous, ImportKubernetes(manifest(path, [primary])))
    with pytest.raises(ValueError, match="No shared Kubernetes"):
        _kubernetes_prior(previous, ImportKubernetes(manifest(path, [deployment("other", {"app": "billing"})]), ["shop"]))
    path.write_text('{"kind":"Pod","kind":"Service","apiVersion":"v1","metadata":{"name":"service"}}', "utf-8")
    with pytest.raises(ValueError, match="duplicate mapping keys"):
        ImportKubernetes(path)
