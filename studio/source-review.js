export function bindSourceReview({nativeJSON, receive, status, diagnostic, prepareAgent}) {
  const byId = id => document.getElementById("source-review" + (id ? "-" + id : ""));
  const dialog = byId("");
  const views = [byId("current"), byId("next")];
  const actions = [...dialog.querySelectorAll("[data-build-choice]")];
  let draft, busy;

  function describe(operation, metadataKey) {
    const kind = operation.kind === "nodes" ? "Node" : operation.kind === "edges" ? "Connection" : "Diagram";
    const identity = operation.objectLabel ? " " + operation.objectLabel :
      Object.hasOwn(operation, "id") ? " " + nativeJSON(operation.id) : "";
    const field = metadataKey !== undefined ? "metadata[" + nativeJSON(metadataKey) + "]" :
      operation.field === "shape" ? "Shape geometry" :
      operation.path?.join(".") || operation.field || operation.paths?.map(path => path.join(".")).join(", ");
    return [kind + identity, field].filter(Boolean).join(" / ");
  }

  async function frame(operation) {
    const kind = operation?.kind;
    const applied = await Promise.all(views.map(async view => {
      const reader = view.diagramEngine;
      if (!reader) return false;
      const found = ["nodes", "edges"].includes(kind) &&
        reader.Save()[kind].some(record => record.id === operation.id);
      const nodes = found && kind === "nodes" ? [operation.id] : [];
      const edges = found && kind === "edges" ? [operation.id] : [];
      reader.Select(nodes, edges);
      return reader.Fit(found ? nodes : null, edges, found).catch(() => false);
    }));
    return applied.every(Boolean);
  }

  async function frameWhenReady(currentDraft, operation) {
    for (let frameIndex = 0; frameIndex < 16; frameIndex++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (currentDraft !== draft || !dialog.open) return;
      if (views.every(view => {
        const surface = view.querySelector(".react-flow");
        return view.diagramEngine?.flow?.viewportInitialized && surface?.clientWidth && surface.clientHeight;
      }) && await frame(operation)) return;
    }
  }

  function preview(view, diagram) {
    if (!diagram) {
      view.diagramEngine?.Destroy();
      return;
    }
    if (view.diagramEngine) view.diagramEngine.Open(diagram);
    else DiagramEngineRuntime.mount(view, diagram, {mode: "reader"});
  }

  function updateActions() {
    for (const button of actions) {
      const choice = button.dataset.buildChoice;
      button.disabled = !!busy || (choice === "apply" && !draft?.ready);
      if (choice === "visual") button.hidden = !draft?.conflict?.keepCanvas;
      if (choice === "assistant") button.hidden = !draft?.ready || draft.kind!=="manifest";
    }
  }

  function show(raw) {
    draft = JSON.parse(raw);
    const {current, next, conflict, changes, changeCount, layoutChanges, layoutChangeCount, kind, manifestChanges} = draft;
    const manifest = kind === "manifest";
    byId("title").textContent = manifest ? "Review manifest update" : "Review source build";
    actions.find(button => button.dataset.buildChoice === "apply").textContent =
      manifest ? "Apply manifest update" : "Apply build as one edit";
    const canPreview = !!current && !!next;
    byId("views").hidden = !canPreview;
    byId("fit").hidden = !canPreview;
    byId("note").textContent = (conflict
      ? "Review the competing values. Your current project stays intact until you apply the update."
      : "Inspect the proposed diagram. Applying keeps compatible canvas edits and updates the diagram in one undoable edit.") +
      (canPreview ? "" : " Larger diagrams use the change list without two live previews.");
    const totals = byId("manifest-changes");
    totals.hidden = !manifestChanges;
    if (manifestChanges) {
      const {added, revised, removed} = manifestChanges;
      totals.textContent = "Connections · " + added + " added · " + revised + " with changed labels or endpoints · " + removed + " removed";
    }
    byId("conflict").hidden = !conflict;
    byId("next-heading").textContent = conflict ? "New source as built" : "Proposed result";
    if (conflict) {
      const op = conflict.operation;
      byId("field").textContent = conflict.type === "viewport" ? "Canvas view" : describe(op, conflict.metadataKey);
      byId("field").title = Object.hasOwn(op, "id") ? "Native ID " + nativeJSON(op.id) : "";
      byId("before").textContent = op.before;
      byId("visual-value").textContent = op.after;
      byId("incoming").textContent = conflict.present ? conflict.incoming : "Absent in new source";
    }
    byId("list").hidden = !!conflict;
    const count = (visible, total, label) => total > visible ?
      "Showing " + visible + " of " + total + " " + label + "s" : total + " " + label + (total === 1 ? "" : "s");
    byId("count").textContent = changes === null ? "The source changed the diagram identity" :
      count(changes.length, changeCount, manifest ? "manifest record change" : "change");
    const makeChange = change => {
      const item = document.createElement("li");
      const label = document.createElement("strong");
      label.textContent = describe(change) + " · " + change.change;
      if (change.objectLabel) label.title = "Native ID " + nativeJSON(change.id);
      item.append(label);
      const fullRecord = manifest && change.before.length + change.after.length > 180;
      if (!fullRecord) {
        const values = document.createElement("span");
        values.textContent = change.before + " → " + change.after;
        item.append(values);
      }
      if (canPreview && ["nodes", "edges"].includes(change.kind)) {
        const focus = document.createElement("button");
        focus.type = "button";
        focus.textContent = "Locate";
        focus.setAttribute("aria-label", "Locate " + describe(change));
        focus.onclick = () => frame(change);
        item.append(focus);
      }
      if (fullRecord) {
        const details = document.createElement("details");
        details.className = "manifest-record";
        const summary = document.createElement("summary");
        summary.textContent = "Record details";
        const values = document.createElement("pre");
        values.textContent = change.before + "\n→\n" + change.after;
        details.append(summary, values);
        item.append(details);
      }
      return item;
    };
    byId("changes").replaceChildren(...(changes ?? []).map(makeChange));
    byId("layout").hidden = !!conflict || !layoutChangeCount;
    byId("layout").open = false;
    byId("layout-count").textContent = count(layoutChanges.length, layoutChangeCount, "layout or route change");
    byId("layout-changes").replaceChildren(...layoutChanges.map(makeChange));
    byId("error").textContent = "";
    if (!dialog.open) dialog.showModal();
    preview(views[0], current);
    preview(views[1], next);
    if (canPreview) void frameWhenReady(draft, conflict?.operation);
    byId("title").focus();
    updateActions();
  }

  async function choose(choice) {
    if (busy || !draft) return;
    if (choice==="assistant") {
      if (!draft.ready || draft.kind!=="manifest") return;
      const {id}=draft;
      draft=null;
      dialog.close();
      prepareAgent(id);
      return;
    }
    busy = true;
    updateActions();
    try {
      const subject = draft.kind === "manifest" ? "Manifest update" : "Build";
      const next = await window.studio.buildReview(draft.id, choice);
      if (next?.review) show(next.review);
      else {
        draft = null;
        dialog.close();
        if (next) {
          await receive(next);
          status(subject + " applied. Choose Save project to keep it.");
        } else status(subject + " review cancelled.");
      }
    } catch (error) {
      if (dialog.open) byId("error").textContent = error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
      else diagnostic(error);
    } finally {
      busy = false;
      updateActions();
    }
  }

  for (const button of actions) button.onclick = () => choose(button.dataset.buildChoice);
  byId("fit").onclick = () => frame();
  dialog.addEventListener("cancel", event => { event.preventDefault(); void choose("cancel"); });
  dialog.addEventListener("close", () => {
    for (const view of views) view.diagramEngine?.Destroy();
  });
  return show;
}
