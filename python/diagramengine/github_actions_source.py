"""Map one prepared GitHub Actions workflow to declared native relationships."""

from collections import deque
from hashlib import sha256
from pathlib import Path
import re
import stat

from . import Diagram, Edge, Node, Save, _fail
from .compose_source import _Input, _pointer
from .params import EdgeParams, EdgeStyleParams, LayoutParams, NodeParams, NodeStyleParams


_FORMAT = "github-actions-workflow"
_WORKFLOW_SUFFIXES = (".yml", ".yaml")
_WORKFLOW_NAMES = {"github-actions" + suffix for suffix in _WORKFLOW_SUFFIXES}
_MAX_BYTES = 2 * 1024 * 1024
_MAX_JOBS = 256
_MAX_NEEDS = 1600
_NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_-]{0,127}\Z")
_EVENT = re.compile(r"[a-z][a-z0-9_]{0,79}\Z")
_FILE = re.compile(r"[A-Za-z0-9_.-]{1,160}\.(?:yml|yaml)\Z", re.IGNORECASE)
_LOCAL_CALL = re.compile(r"\./\.github/workflows/([^/]+)\Z")
_REMOTE_CALL = re.compile(r"([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)/\.github/workflows/([^/@]+)@([^@\s]+)\Z")
_RUNNER = re.compile(r"[A-Za-z0-9_. -]{1,128}\Z")


def _looks_like_workflow(path):
    return (path.name.lower() in _WORKFLOW_NAMES or
            (path.suffix.lower() in _WORKFLOW_SUFFIXES and
             tuple(part.lower() for part in path.parts[-3:-1]) == (".github", "workflows")))


def _identity(role, *parts):
    return f"gha-{role}:" + sha256(_pointer(parts).encode("utf-8")).hexdigest()


def _local_bytes(path):
    if path.suffix.lower() not in _WORKFLOW_SUFFIXES or str(path).startswith(("//", "\\\\")):
        _fail("Choose one local GitHub Actions YAML workflow")
    if not _FILE.fullmatch(path.name):
        _fail("Use a workflow filename made of letters, digits, dots, underscores or hyphens")
    try:
        if not stat.S_ISREG(path.lstat().st_mode):
            _fail("Choose one regular GitHub Actions workflow file")
        with path.open("rb") as stream:
            data = stream.read(_MAX_BYTES + 1)
    except OSError:
        _fail("Choose a readable local GitHub Actions workflow")
    if not data or len(data) > _MAX_BYTES:
        _fail("Provide a nonempty GitHub Actions workflow of at most 2 MiB")
    return data


def _text(syntax, entry, role):
    if entry is None:
        return None
    value = syntax.scalar(entry.value)
    if (not isinstance(value, str) or len(value) > 400 or
            any(ord(char) < 32 and char not in "\r\n\t" for char in value)):
        _fail(f"Use a literal GitHub Actions {role} of at most 400 characters")
    return value


def _events(syntax, entry):
    if entry is None:
        _fail("A GitHub Actions workflow needs an on declaration")
    fields = syntax.mapping(entry.value)
    members = syntax.sequence(entry.value) if fields is None else None
    events = (list(fields) if fields is not None else
              [syntax.scalar(item.value) for item in members] if members is not None else
              [syntax.scalar(entry.value)])
    if not 1 <= len(events) <= 64 or any(not isinstance(event, str) or not _EVENT.fullmatch(event) for event in events):
        _fail("Use literal GitHub Actions event names in on")
    if len(set(events)) != len(events):
        _fail("Use distinct GitHub Actions event names in on")
    return sorted(events)


def _needs(syntax, name, entry, known):
    if entry is None:
        return {}
    path = ("jobs", name, "needs")
    members = syntax.sequence(entry.value)
    records = ((syntax.scalar(entry.value), path),) if members is None else (
        (syntax.scalar(member.value), (*path, i)) for i, member in enumerate(members))
    result = {}
    for prerequisite, pointer in records:
        if not isinstance(prerequisite, str) or prerequisite not in known:
            _fail(f"GitHub Actions job {name} needs an undeclared job")
        if prerequisite in result:
            _fail(f"GitHub Actions job {name} repeats a prerequisite")
        result[prerequisite] = _pointer(pointer)
    return result


def _callee(syntax, entry):
    uses = _text(syntax, entry, "reusable workflow location")
    if match := _LOCAL_CALL.fullmatch(uses):
        file, = match.groups()
        repository, ref = None, None
    elif match := _REMOTE_CALL.fullmatch(uses):
        repository, file, ref = match.groups()
        if any(part in {".", ".."} for part in repository.split("/")) or any(
                ch in ref for ch in "${}\\") or not ref.isprintable():
            _fail("Use a literal GitHub Actions reusable workflow reference")
    else:
        _fail("Use a literal GitHub Actions reusable workflow location")
    if not _FILE.fullmatch(file):
        _fail("Use a GitHub Actions reusable workflow filename")
    return {"repository": repository, "file": file, "ref": ref, "uses": uses}


def _runner_list(syntax, entry):
    if entry is None:
        return [], False
    members = syntax.sequence(entry.value)
    fields = [entry] if members is None else members
    if len(fields) > 64:
        _fail("A workflow job exceeds the 64 runner label limit")
    values = [syntax.scalar(field.value) for field in fields]
    literal = [value for value in values if isinstance(value, str) and _RUNNER.fullmatch(value)]
    return literal, len(values) != len(literal)


def _runners(syntax, entry):
    if entry is None:
        return None
    fields = syntax.mapping(entry.value)
    if fields is None:
        labels, dynamic = _runner_list(syntax, entry)
        return {"labels": labels, "dynamic": dynamic} if labels or dynamic else None
    labels, dynamic = _runner_list(syntax, fields.get("labels"))
    group = fields.get("group")
    group_value = syntax.scalar(group.value) if group is not None else None
    if isinstance(group_value, str) and _RUNNER.fullmatch(group_value):
        return {"group": group_value, "labels": labels, "dynamic": dynamic}
    return {"labels": labels, "dynamic": dynamic or group is not None or bool(fields.keys() - {"labels"})}


def _select(graph, jobs):
    waiting = {job: len(prerequisites) for job, prerequisites in graph.items()}
    followers = {job: [] for job in graph}
    for job, prerequisites in graph.items():
        for prerequisite in prerequisites:
            followers[prerequisite].append(job)
    pending = deque(job for job, count in waiting.items() if not count)
    visited = 0
    while pending:
        visited += 1
        for follower in followers[pending.popleft()]:
            waiting[follower] -= 1
            if not waiting[follower]:
                pending.append(follower)
    if visited != len(graph):
        _fail("GitHub Actions job prerequisites contain a cycle")

    if jobs is None:
        return sorted(graph), None
    if (not isinstance(jobs, (list, tuple)) or not jobs or len(jobs) > _MAX_JOBS or
            any(not isinstance(job, str) or job not in graph for job in jobs)):
        _fail("Select a nonempty list of exact GitHub Actions job identities")
    if len(set(jobs)) != len(jobs):
        _fail("Select distinct GitHub Actions jobs")
    included = set(jobs)
    pending.extend(jobs)
    while pending:
        extra = graph[pending.popleft()].keys() - included
        included.update(extra)
        pending.extend(extra)
    return sorted(included), sorted(jobs)


def _require_compatible_actions(prior, incoming):
    source = prior["metadata"].get("source")
    next_source = incoming["metadata"]["source"]
    if (not isinstance(source, dict) or source.get("format") != _FORMAT or
            source.get("file") != next_source["file"] or
            source.get("selected_jobs") != next_source["selected_jobs"]):
        _fail("Refresh from the same GitHub Actions workflow filename and job selection")
    def jobs(doc):
        return {node["id"] for node in doc["nodes"] if node["metadata"].get("kind") == "github-actions-job"}
    if not jobs(prior) & jobs(incoming):
        _fail("No shared GitHub Actions job identifies a compatible workflow refresh")


def _save_workflow_import(document, source, path, output):
    if source == path or (path.exists() and source.samefile(path)):
        _fail("Choose a diagram output separate from the workflow input")
    Save(document, path)
    metadata = document["metadata"]["source"]
    return {"imported": True, "output": output,
            "source": {key: metadata[key] for key in ("format", "file", "sha256")},
            "jobs": sum(node["metadata"]["kind"] == "github-actions-job" for node in document["nodes"]),
            "connections": len(document["edges"])}


def ImportGitHubWorkflow(path: str | Path, jobs: list[str] | tuple[str, ...] | None = None, *,
                         id: str | int | None = None, title: str | None = None) -> dict:
    """Read native job prerequisites and opaque workflow calls from prepared YAML.

    Selecting jobs includes their declared transitive prerequisites. Runtime
    expressions, steps, trigger filters and referenced workflows stay opaque.
    """
    source = Path(path)
    data = _local_bytes(source)
    try:
        text = data.decode("utf-8-sig")
    except UnicodeError:
        _fail("Use a UTF-8 GitHub Actions workflow")
    syntax = _Input(text, False, subject="GitHub Actions", extra="workflows", allow_merge=False)
    workflow = syntax.mapping(syntax.root)
    events = _events(syntax, workflow.get("on")) if workflow is not None else []
    fields = syntax.mapping(workflow["jobs"].value) if workflow and "jobs" in workflow else None
    if not fields or len(fields) > _MAX_JOBS or any(not _NAME.fullmatch(job) for job in fields):
        _fail("Use between 1 and 256 literal GitHub Actions job identities in jobs")
    graph, records = {}, {}
    for job, item in fields.items():
        settings = syntax.mapping(item.value)
        if settings is None:
            _fail(f"Expected a mapping for GitHub Actions job {job}")
        graph[job] = _needs(syntax, job, settings.get("needs"), fields)
        name = _text(syntax, settings.get("name"), "job name")
        if "uses" in settings and {"runs-on", "steps"} & settings.keys():
            _fail(f"GitHub Actions job {job} mixes a reusable call with runner settings")
        callee = _callee(syntax, settings["uses"]) if "uses" in settings else None
        records[job] = (name, _runners(syntax, settings.get("runs-on")), "if" in settings, callee)
    if sum(len(needs) for needs in graph.values()) > _MAX_NEEDS:
        _fail("GitHub Actions workflow exceeds the declared prerequisite limit")
    included, selection = _select(graph, jobs)
    file = source.name
    job_ids = {job: _identity("job", file, job) for job in included}
    nodes, edges, callees = [], [], {}
    job_style = NodeStyleParams(fill="#EAF3FD", border_color="#466B97", color="#122D50",
                                font_size=16, shadow=False)
    call_style = NodeStyleParams(fill="#F1EDF9", border_color="#786294", color="#33254C",
                                 font_size=16, shadow=False)
    normal_edge = EdgeStyleParams(color="#41617F", width=2)
    opaque_edge = EdgeStyleParams(color="#715787", width=2, dash="dashed")
    route = EdgeParams(direction="directed", routing="orthogonal")
    for job in included:
        name, runners, conditional, callee = records[job]
        display = name if name and len(name) <= 55 and "$" not in name and not set(name) & {"\r", "\n", "\t"} else job
        if not display.strip():
            display = job
        nodes.append(Node(
            job_ids[job], display,
            NodeParams=NodeParams(width=min(500, max(170, 9 * len(display) + 32)), height=60),
            NodeStyleParams=job_style,
            metadata={"kind": "github-actions-job", "role": "job", "job": job, "declared_name": name,
                      "runners": runners, "conditional": conditional, "pointer": _pointer(("jobs", job))},
        ))
        for prerequisite, pointer in sorted(graph[job].items()):
            edges.append(Edge(
                _identity("needs", file, prerequisite, job), job_ids[prerequisite], job_ids[job],
                EdgeParams=route, EdgeStyleParams=normal_edge,
                metadata={"kind": "github-actions-declared-needs", "from_job": prerequisite,
                          "to_job": job, "pointer": pointer},
            ))
        if callee is not None:
            target_key = (callee["repository"] or "", callee["file"])
            target_id = _identity("workflow", file, *target_key)
            if target_key not in callees:
                display = "\n".join(part for part in target_key if part)
                callees[target_key] = Node(
                    target_id, display,
                    NodeParams=NodeParams(width=min(500, max(184, 8 * max(map(len, target_key)) + 34)), height=72),
                    NodeStyleParams=call_style,
                    metadata={"kind": "github-actions-workflow-reference", "role": "reusable-workflow", "opaque": True,
                              "repository": callee["repository"], "file": callee["file"]},
                )
            edges.append(Edge(
                _identity("call", file, job, *target_key), job_ids[job], target_id, "calls",
                EdgeParams=route, EdgeStyleParams=opaque_edge,
                metadata={"kind": "github-actions-declared-call", "pointer": _pointer(("jobs", job, "uses")), **callee},
            ))
    nodes.extend(callees[key] for key in sorted(callees))
    name = _text(syntax, workflow.get("name"), "workflow name") or source.stem
    identity = _identity("workflow", file) if id is None else id
    caption = name if title is None else title
    return Diagram(nodes, edges, title=caption, id=identity, LayoutParams=LayoutParams(direction="LR"),
                   metadata={"source": {"format": _FORMAT, "file": file, "name": name, "sha256": sha256(data).hexdigest(),
                                        "selected_jobs": selection, "events": events, "declared_jobs": len(fields)}})
