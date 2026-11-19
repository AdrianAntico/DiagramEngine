export function bindSourceReview({nativeJSON, receive, status, diagnostic}) {
  const byId = id => document.getElementById("source-review" + (id ? "-" + id : ""));
  const dialog = byId("");
  const views = [byId("current"), byId("next")];
  const actions = [...dialog.querySelectorAll("[data-build-choice]")];
  let draft, busy;

  function describe(operation) {
    const kind = operation.kind === "nodes" ? "Node" : operation.kind === "edges" ? "Connection" : "Diagram";
    const identity = Object.hasOwn(operation, "id") ? " " + nativeJSON(operation.id) : "";
    const field = operation.path?.join(".") || operation.field || operation.paths?.map(path => path.join(".")).join(", ");
    return [kind + identity, field].filter(Boolean).join(" / ");
  }

  function showValue(value) {
    const text = nativeJSON(value);
    return text && text.length > 4000 ? text.slice(0, 4000) + "\n… value preview shortened" : text ?? "Absent";
  }

  function frame(operation) {
    const kind = operation?.kind;
    for (const view of views) {
      const reader = view.diagramEngine;
      if (!reader) continue;
      const found = ["nodes", "edges"].includes(kind) &&
        reader.Save()[kind].some(record => record.id === operation.id);
      const nodes = found && kind === "nodes" ? [operation.id] : [];
      const edges = found && kind === "edges" ? [operation.id] : [];
      reader.Select(nodes, edges);
      reader.Fit(found ? nodes : null, edges).catch(() => {});
    }
  }

  async function frameWhenReady(currentDraft, operation) {
    for (let frameIndex = 0; frameIndex < 12; frameIndex++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (currentDraft !== draft || !dialog.open) return;
      if (views.every(view => view.diagramEngine?.flow?.viewportInitialized)) {
        frame(operation);
        return;
      }
    }
  }

  function preview(view, diagram) {
    if (!diagram) {
      view.diagramEngine?.Destroy();
      return;
    }
    const serialized = nativeJSON(diagram);
    if (view.diagramEngine) view.diagramEngine.Open(serialized);
    else DiagramEngineRuntime.mount(view, serialized, {mode: "reader"});
  }

  function updateActions() {
    for (const button of actions) {
      const choice = button.dataset.buildChoice;
      button.disabled = !!busy || (choice === "apply" && !draft?.ready);
      if (choice === "visual") button.hidden = !draft?.conflict?.keepCanvas;
    }
  }

  function show(raw) {
    draft = JSON.parse(raw);
    const {current, next, conflict, changes, changeCount} = draft;
    const canPreview = !!current && !!next;
    byId("views").hidden = !canPreview;
    byId("note").textContent = (conflict
      ? "Review the competing values. Your current project stays intact until you apply a build."
      : "Inspect the proposed diagram. Applying keeps compatible canvas edits and replaces the source build in one undoable edit.") +
      (canPreview ? "" : " Visual previews are limited to 350 nodes and 700 connections per diagram.");
    byId("conflict").hidden = !conflict;
    byId("next-heading").textContent = conflict ? "New source as built" : "Proposed result";
    if (conflict) {
      const op = conflict.operation;
      byId("field").textContent = describe(op) + " — " + conflict.message;
      byId("before").textContent = showValue(op.before);
      byId("visual-value").textContent = showValue(op.after);
      byId("incoming").textContent = conflict.present ? showValue(conflict.incoming) : "Absent in new source";
    }
    byId("list").hidden = !!conflict;
    byId("count").textContent = changes === null ? "The source changed the diagram identity" :
      changeCount > changes.length ? "Showing the first " + changes.length + " of " + changeCount + " changes" :
      changeCount + (changeCount === 1 ? " change" : " changes");
    byId("changes").replaceChildren(...(changes ?? []).map(change => {
      const item = document.createElement("li");
      const label = document.createElement("strong");
      label.textContent = describe(change) + " · " + change.change;
      const values = document.createElement("span");
      values.textContent = showValue(change.before) + " → " + showValue(change.after);
      item.append(label, values);
      if (canPreview && ["nodes", "edges"].includes(change.kind)) {
        const focus = document.createElement("button");
        focus.type = "button";
        focus.textContent = "Locate";
        focus.setAttribute("aria-label", "Locate " + describe(change));
        focus.onclick = () => frame(change);
        item.append(focus);
      }
      return item;
    }));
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
    busy = true;
    updateActions();
    try {
      const next = await window.studio.buildReview(draft.id, choice);
      if (next?.review) show(next.review);
      else {
        draft = null;
        dialog.close();
        if (next) {
          await receive(next);
          status("Build applied. Choose Save project to keep it.");
        } else status("Build review cancelled.");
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
  dialog.addEventListener("cancel", event => { event.preventDefault(); void choose("cancel"); });
  dialog.addEventListener("close", () => {
    for (const view of views) view.diagramEngine?.Destroy();
  });
  return show;
}
