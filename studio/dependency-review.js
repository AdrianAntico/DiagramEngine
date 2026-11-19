import {key} from "../js/model.js";

export function bindDependencyReview({mount, prepare}) {
  const element = name => document.getElementById("dependency-" + name);
  const dialog = element("review"), direction = element("direction"), targets = element("targets");
  const run = element("run"), scope = element("scope"), status = element("status"), error = element("error");
  const results = element("results"), summary = element("summary"), evidence = element("evidence"), preview = element("preview");
  const view = element("view"), location = element("location");
  const pageSize = 12;
  let session, locationRequest = 0;

  function updateControls() {
    const inactive = !session || session.busy || session.stale || !session.eligible;
    direction.disabled = targets.disabled = run.disabled = inactive;
  }

  function clearResults() {
    locationRequest++;
    view.diagramEngine?.Destroy();
    evidence.replaceChildren();
    preview.hidden = results.hidden = true;
  }

  function invalidate() {
    if (!dialog.open || !session) return;
    session.stale = true;
    clearResults();
    status.textContent = "";
    error.textContent = "The diagram or selection changed. Close and reopen dependency analysis.";
    updateControls();
  }

  function make(name, value) {
    const item = document.createElement(name);
    if (value !== undefined) item.textContent = value;
    return item;
  }

  function nameOf(kind, id) {
    const label = session[kind].get(key(id))?.label;
    return label ? label + " (" + JSON.stringify(id) + ")" : JSON.stringify(id);
  }

  async function locate(kind, id) {
    const address = ++locationRequest, active = session;
    status.textContent = "Locating " + nameOf(kind, id);
    error.textContent = "";
    location.textContent = nameOf(kind, id);
    preview.hidden = false;
    try {
      if (!view.diagramEngine) DiagramEngineRuntime.mount(view, active.preview, {mode:"reader"});
      const reader = view.diagramEngine;
      const nodes = kind === "nodes" ? [id] : [], edges = kind === "edges" ? [id] : [];
      reader.Select(nodes, edges);
      for (let i = 0; i < 12 && !reader.flow?.viewportInitialized; i++)
        await new Promise(resolve => requestAnimationFrame(resolve));
      if (session !== active || locationRequest !== address) return;
      if (!reader.flow?.viewportInitialized || !await reader.Fit(nodes, edges))
        throw Error("The object could not be framed. Try Locate again.");
      if (session === active && locationRequest === address) {
        status.textContent = "Located " + nameOf(kind, id);
        preview.scrollIntoView({block:"nearest"});
      }
    } catch (cause) {
      if (session === active && locationRequest === address) {
        status.textContent = "";
        error.textContent = cause.message;
      }
    }
  }

  function linked(kind, id) {
    if (!session.preview) return make("span", nameOf(kind, id));
    const full = nameOf(kind, id), label = session[kind].get(key(id))?.label;
    const button = make("button", label && session.labels[kind].get(label) === 1 ? label : full);
    button.type = "button";
    button.title = full;
    button.setAttribute("aria-label", "Locate " + (kind === "nodes" ? "node " : "connector ") + full);
    button.onclick = () => locate(kind, id);
    return button;
  }

  function section(title, rows, draw, open = false) {
    const details = make("details"), list = make("ul");
    const heading = make("summary", title + " (" + rows.length + ")");
    details.open = open;
    details.append(heading, list);
    if (!rows.length) list.append(make("li", "None"));
    const counter = make("span"), previous = make("button", "Previous"), next = make("button", "More");
    let start = 0;
    const render = () => {
      if (rows.length) list.replaceChildren(...rows.slice(start, start + pageSize).map(row => {
        const entry = make("li");
        entry.append(...draw(row));
        return entry;
      }));
      previous.disabled = start === 0;
      next.disabled = start + pageSize >= rows.length;
      counter.textContent = (start + 1) + "–" + Math.min(start + pageSize, rows.length) + " of " + rows.length;
    };
    if (rows.length > pageSize) {
      const pages = make("div");
      pages.className = "dependency-pages";
      counter.setAttribute("aria-live", "polite");
      previous.type = next.type = "button";
      previous.onclick = () => { start -= pageSize; render(); if (previous.disabled) next.focus(); };
      next.onclick = () => { start += pageSize; render(); if (next.disabled) previous.focus(); };
      pages.append(previous, counter, next);
      details.append(pages);
    }
    render();
    evidence.append(details);
  }

  function show(result, rendered) {
    session.preview = rendered;
    results.hidden = false;
    const all = targets.value === "all";
    const paths = (label, rows) => section(label, rows, ({node, via, edge}) => [
      linked("nodes", node), " via ", linked("nodes", via), " using ", linked("edges", edge),
    ], result.plan !== null);
    status.textContent = "";
    summary.textContent = result.plan === null
      ? "The required graph contains a cycle. No prerequisite-first order is available."
      : result.required.length + " required " + (result.required.length === 1 ? "node." : "nodes.");
    if (all) evidence.append(make("p", "All selected connector endpoints are targets. Pick a specific target to see its prerequisite and downstream paths."));
    if (!rendered) evidence.append(make("p", "This diagram exceeds the read-only Locate preview limit."));
    if (!all) {
      paths("Prerequisite paths", result.prerequisite_paths);
      paths("Downstream impact paths", result.impact_paths);
    }
    section("Prerequisite-first order", (result.plan ?? []).map((id, index) => ({id, index})),
      ({id, index}) => [make("span", (index + 1) + ". "), linked("nodes", id)], all && result.plan !== null);
    section("Cycle witness steps", result.cycles.flatMap(({witness}, index) => witness.edges.map((edge, step) =>
      ({cycle:index + 1, step:step + 1, from:witness.nodes[step], to:witness.nodes[step + 1], edge}))),
    ({cycle, step, from, to, edge}) => [
      "Cycle " + cycle + ", step " + step + ": ", linked("nodes", from), " → ", linked("nodes", to),
      " using ", linked("edges", edge),
    ], result.cycles.length > 0);
  }

  async function analyze() {
    const active = session;
    if (!active?.eligible || active.stale || active.busy) return;
    clearResults();
    active.busy = true;
    updateControls();
    status.textContent = "Analyzing selected dependencies…";
    error.textContent = "";
    try {
      const [token, revision] = await prepare();
      if (session !== active || active.stale) return;
      const selection = {edges:active.edgesSelected, targets:active.targetSets.get(targets.value), prerequisite_end:direction.value};
      const {result, preview: rendered} = await window.studio.analyzeDependencies(selection, token, revision);
      if (session === active && !active.stale) show(result, rendered);
    } catch (cause) {
      if (session === active && !active.stale) {
        status.textContent = "";
        error.textContent = cause.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
      }
    } finally {
      if (session === active) {
        active.busy = false;
        updateControls();
      }
    }
  }

  run.onclick = analyze;
  for (const control of [direction, targets]) control.onchange = () => {
    clearResults();
    status.textContent = error.textContent = "";
  };
  dialog.addEventListener("close", () => { session = undefined; clearResults(); });
  mount.addEventListener("diagramengine:change", invalidate);
  mount.addEventListener("diagramengine:selection", invalidate);
  mount.addEventListener("diagramengine:destroy", invalidate);
  window.studio.onProject(invalidate);

  return () => {
    const diagram = mount.diagramEngine;
    if (!diagram) return;
    const {document: native, selection} = diagram.Inspect();
    const nodes = new Map(native.nodes.map(node => [key(node.id), node]));
    const edges = new Map(native.edges.map(edge => [key(edge.id), edge]));
    const routes = selection.edges.map(id => edges.get(key(id)));
    const eligible = (routes.length > 0 || selection.nodes.length > 0) &&
      routes.every(edge => edge?.EdgeParams.direction === "directed");
    const endpoints = new Map();
    if (eligible) for (const edge of routes) {
      for (const id of [edge.source, edge.target]) endpoints.set(key(id), id);
    }
    const counts = index => {
      const labels = new Map();
      for (const {label} of index.values()) {
        if (label) labels.set(label, (labels.get(label) ?? 0) + 1);
      }
      return labels;
    };
    const targetSets = new Map();
    const choices = [];
    const add = (label, value, ids) => { choices.push(new Option(label, value)); targetSets.set(value, ids); };
    if (selection.nodes.length) add("Selected nodes (" + selection.nodes.length + ")", "selected", selection.nodes);
    if (endpoints.size) add("All declared endpoints", "all", null);
    session = {nodes, edges, labels:{nodes:counts(nodes), edges:counts(edges)}, targetSets, eligible,
      edgesSelected:selection.edges};
    let index = 0;
    for (const id of endpoints.values()) add(nameOf("nodes", id), String(index++), [id]);
    targets.replaceChildren(...choices);
    direction.value = "source";
    scope.textContent = routes.length + " selected " + (routes.length === 1 ? "connector supplies" : "connectors supply") +
      " the declared relationships. Diagram content and history are unchanged.";
    status.textContent = "";
    error.textContent = eligible ? "" : routes.length
      ? "Dependency connectors must have one arrow direction. Close and select only directed connectors."
      : "Close and select directed connectors, or an independent node, on the diagram.";
    updateControls();
    dialog.showModal();
    if (eligible) direction.focus();
  };
}
