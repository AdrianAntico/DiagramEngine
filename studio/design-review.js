import {designProfiles} from "./design-profiles.mjs";

export function bindDesignReview({mount, prepare, receive, status, diagnostic}) {
  const byId = name => document.getElementById("design-" + name);
  const dialog = byId("review");
  const profile = byId("profile"), body = byId("body"), scale = byId("scale");
  const keep = byId("keep-surfaces"), spacing = byId("spacing"), preserve = byId("selection");
  const views = [byId("before"), byId("after")];
  const alternate=byId("alternate");
  const controls = [profile, body, scale, keep, spacing, preserve, alternate, byId("preview"), byId("layout")];
  let selection, stage, draft, busy = false, layoutBusy = false, layoutDraft=false;

  for (const [id, value] of Object.entries(designProfiles)) profile.add(new Option(value.name, id));

  function disableControls() {
    for (const control of controls) control.disabled = busy;
    byId("cancel").disabled=busy && !layoutBusy;
    preserve.disabled ||= !selection?.nodes.length && !selection?.edges.length;
    byId("apply").textContent=layoutDraft ? "Apply layout" : "Apply design";
    byId("apply").disabled = busy || !draft?.id;
  }

  function clearComparison() {
    draft = undefined;
    layoutDraft=false;
    for (const view of views) { view.diagramEngine?.Destroy(); view.replaceChildren(); }
    byId("views").hidden = byId("fit").hidden = byId("fit-guide").hidden = true;
    byId("status").textContent = "Preview the profile to compare both diagrams.";
    byId("error").textContent = "";
    disableControls();
  }

  function useProfile() {
    const settings = designProfiles[profile.value];
    body.value = settings.typography.body_size;
    scale.value = settings.typography.scale;
    byId("profile-summary").textContent = settings.summary;
    clearComparison();
  }

  async function fit(expected) {
    for (let frame = 0; frame < 12; frame++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (expected !== draft || !dialog.open) return;
      if (views.every(view => view.diagramEngine?.flow?.viewportInitialized)) {
        await Promise.all(views.map(view => view.diagramEngine.Fit()));
        return;
      }
    }
  }

  function errorText(error) {
    byId("error").textContent = (error.message || String(error)).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
  }

  async function preview() {
    if (busy || !body.reportValidity() || !scale.reportValidity()) return;
    clearComparison();
    busy = true;
    disableControls();
    byId("status").textContent = "Preparing design preview…";
    try {
      const token = await prepare();
      const edits = {body: body.valueAsNumber, scale: scale.valueAsNumber, keepSurfaces: keep.checked, spacing: spacing.checked};
      const result = await window.studio.previewDesign(profile.value, edits,
        preserve.checked ? selection : {nodes: [], edges: []}, token);
      draft = result;
      stage = result.id;
      const ready = !!result.before && !!result.after;
      byId("views").hidden = byId("fit").hidden = !ready;
      byId("fit-guide").hidden = !result.id;
      if (ready) {
        for (const [index, raw] of [result.before, result.after].entries())
          DiagramEngineRuntime.mount(views[index], raw, {mode: "reader"});
        void fit(result).catch(errorText);
      }
      const message = result.id ? "Review the design before applying it." : "The profile makes no changes.";
      const protectedText = result.protected ? " Protected objects: " + result.protected + "." : "";
      byId("status").textContent = message + protectedText +
        (ready ? "" : " This diagram exceeds the side-by-side preview limit.");
    } catch (error) {
      byId("status").textContent = "";
      errorText(error);
    } finally {
      busy = false;
      disableControls();
      byId("preview").focus();
    }
  }

  async function previewLayout() {
    if (busy) return;
    clearComparison();
    busy=layoutBusy=true;
    disableControls();
    byId("status").textContent="Rendering and checking layout alternatives…";
    try {
      const token=await prepare();
      if (!dialog.open) return;
      const result=await window.studio.previewLayout(preserve.checked ? selection : {nodes:[],edges:[]},alternate.checked,token);
      if (!dialog.open) return;
      draft=result;
      layoutDraft=true;
      stage=result.id;
      const reason={
        motion_protected:"Animated objects keep their authored geometry.",
        coverage_limit:"For this diagram, choose Multi-scale publication when exporting to editable PowerPoint.",
        protected_scope:"The selected or protected shapes leave no eligible layout.",
        incomplete_measurement:"Route or text coverage was incomplete. The current layout is retained.",
      }[result.reason];
      byId("status").textContent=reason ?? (result.id ?
        `${result.name}. Minimum fitted text ${result.minimumBefore.toFixed(1)} to ${result.minimumAfter.toFixed(1)} px.` :
        "No measured layout improved readability without a routing or text regression.")+
        (result.needsPages ? " For more room, choose Multi-scale publication when exporting to editable PowerPoint." : "");
      if (result.id) {
        for (const [index,png] of [result.before,result.after].entries()) {
          const image=document.createElement("img");
          image.alt=index===0 ? "Current production render" : "Proposed production render";
          image.src="data:image/png;base64,"+png;
          views[index].replaceChildren(image);
        }
        byId("views").hidden=false;
      }
    } catch(error) {
      if (dialog.open) { byId("status").textContent=""; errorText(error); }
    } finally {
      busy=layoutBusy=false;
      disableControls();
    }
  }

  async function finish(apply) {
    if (layoutBusy && !apply) {
      await window.studio.cancelLayoutPreview();
      stage=undefined;
      dialog.close();
      return;
    }
    if (busy || (apply && !draft?.id)) return;
    busy = true;
    disableControls();
    try {
      if (apply) await prepare();
      const result = stage && await window.studio.designReview(stage, apply ? "apply" : "cancel");
      const layout=layoutDraft;
      stage = undefined;
      dialog.close();
      if (apply) {
        await receive(result);
        status(layout ? "Layout applied. Undo restores the previous layout." :
          "Design applied. Undo restores the previous design.");
      }
    } catch (error) {
      if (!dialog.open) diagnostic(error);
      else if (apply) {
        errorText(error);
        draft = undefined;
      } else {
        stage = undefined;
        dialog.close();
      }
    } finally { busy = false; disableControls(); }
  }

  profile.addEventListener("change", useProfile);
  for (const input of [body, scale, keep, spacing, preserve, alternate]) input.addEventListener("input", clearComparison);
  byId("preview").onclick = preview;
  byId("layout").onclick = previewLayout;
  byId("fit").onclick = () => fit(draft).catch(errorText);
  byId("cancel").onclick = () => finish(false);
  byId("apply").onclick = () => finish(true);
  dialog.addEventListener("cancel", event => { event.preventDefault(); void finish(false); });
  dialog.addEventListener("close", clearComparison);

  return () => {
    const active = mount.diagramEngine?.Inspect().selection;
    if (!active || dialog.open) return;
    selection = active;
    preserve.checked = !!(active.nodes.length || active.edges.length);
    useProfile();
    dialog.showModal();
    profile.focus();
  };
}
