"""Literal source topology, stable identities, and bounded refusal behavior."""

import json
import shutil
import subprocess

import pytest

from diagramengine import ComposePublication, Discover, ImportKubernetes, Open, Save
from diagramengine._source_open import _main as studio_source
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
---
apiVersion: v1
kind: Service
metadata: {name: managed-externally, namespace: null}
spec: {selector: null, ports: [{port: 443, protocol: null}]}
""", encoding="utf-8")
    diagram = ImportKubernetes(path)
    assert len(diagram["edges"]) == 1
    by_name = {node["metadata"]["source"]["name"]: node["metadata"] for node in diagram["nodes"]}
    assert by_name["billing"]["servicePorts"] == [{"port": 80, "protocol": "TCP", "targetPort": "http"}]
    assert by_name["managed-externally"]["servicePorts"] == [{"port": 443, "protocol": "TCP"}]
    assert by_name["managed-externally"]["source"]["namespace"] == "default"
    assert {row["reason"] for row in diagram["metadata"]["source"]["observations"]} == {"service_has_no_local_selector"}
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


def test_studio_source_refresh_retains_namespace_and_refuses_unrelated_sources(tmp_path):
    path = tmp_path / "kubernetes.json"
    primary = deployment("primary", {"app": "billing"})
    previous = tmp_path / "prior.diagram.json"
    Save(ImportKubernetes(manifest(path, [primary]), ["shop"]), previous)
    result = tmp_path / "accepted"
    result.mkdir()
    manifest(path, [primary, deployment("unrelated", {"app": "billing"}, "outside"),
                    deployment("added", {"app": "billing"})])
    studio_source(path, result, "read", previous)
    graph = Open(result / "source.diagram.json")
    assert graph["metadata"]["source"]["namespaces"] == ["shop"]
    assert {node["metadata"]["source"]["name"] for node in graph["nodes"]} == {"added", "primary"}
    manifest(path, [deployment("different-project", {"app": "billing"})])
    with pytest.raises(ValueError, match="No shared Kubernetes"):
        studio_source(path, result, "read", previous)
    assert Open(result / "source.diagram.json") == graph


@pytest.mark.skipif(not shutil.which("Rscript"), reason="Rscript is required for installed parity")
def test_installed_r_import_returns_same_native_document(tmp_path):
    path = manifest(tmp_path / "manifest.json", [deployment("primary", {"app": "billing"})])
    destination = tmp_path / "from-r.json"
    script = """
args <- commandArgs(trailingOnly = TRUE)
library(DiagramEngine)
stopifnot(identical(names(formals(ImportKubernetes)), c('path', 'namespaces', 'id', 'title')))
Save(ImportKubernetes(args[[1]], 'shop', title = 'Prepared service'), args[[2]])
"""
    program = tmp_path / "import.R"
    program.write_text(script, encoding="utf-8")
    result = subprocess.run(["Rscript", "--vanilla", str(program), str(path), str(destination)],
                            capture_output=True, text=True, timeout=40)
    if "there is no package called" in result.stderr and "DiagramEngine" in result.stderr:
        pytest.skip("DiagramEngine is unavailable in the R library")
    assert result.returncode == 0, result.stderr
    assert Open(destination) == ImportKubernetes(path, ["shop"], title="Prepared service")
