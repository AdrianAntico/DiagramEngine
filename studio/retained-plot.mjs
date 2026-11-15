import {randomUUID} from "node:crypto";

// The owner provides the native request, model read-back and finished receipt.
export async function patchMountedPlotTitle(viewer, id, edit) {
  if (!edit || !["text", "subtext"].includes(edit.field) || typeof edit.previous !== "string" ||
      typeof edit.value !== "string" || edit.value === edit.previous) return false;
  const token = randomUUID();
  const payload = JSON.stringify({id, edit, token});
  return viewer.executeJavaScript(`
    (async ({id, edit, token}) => {
      const panel = [...document.querySelectorAll("[data-component]")].find(node => node.dataset.component === id);
      if (panel?.dataset.status !== "ready") return false;
      const frame = panel.querySelector("iframe");
      const doc = frame?.contentDocument, owner = frame?.contentWindow?.PlotEngine;
      if (!doc || typeof owner?.apply !== "function" || typeof owner?.state !== "function" ||
          typeof owner?.getChart !== "function") return false;
      const charts = doc.querySelectorAll('[data-vi-render="ready"]');
      if (charts.length !== 1 || !charts[0].id) return false;
      const element = charts[0], native = owner.getChart(element);
      const before = owner.state(element, true);
      const matchesTitle = (state, value) =>
        state.option?.title?.length === 1 && state.option.title[0][edit.field] === value;
      if (!native || before.playback || before.recovery_required || !matchesTitle(before, edit.previous)) return false;
      const packet = {contract:"plotengine.update", version:"1.0.0", id:element.id, op:"patch",
        token, request:1, option:{title:{[edit.field]:edit.value}}};
      owner.apply(packet);
      const deadline = performance.now() + 1200;
      while (performance.now() < deadline) {
        if (frame.contentDocument !== doc || owner.getChart(element) !== native) return false;
        const state = owner.state(element);
        if (state.request?.token !== token || state.revision !== before.revision + 1 ||
            state.status !== "applied" || state.recovery_required) return false;
        if (state.stage === "render_finished") return matchesTitle(owner.state(element, true), edit.value);
        await new Promise(resolve => setTimeout(resolve, 24));
      }
      return false;
    })(${payload})`);
}
