import {workspacePreferences} from "./workspace-preferences.mjs";

export function bindWorkspace({workspace, diagram, buttons, editor, initial, persist, onModeChange}) {
  const settings = workspacePreferences(initial);
  diagram.dataset.studioPanel = settings.dock ?? "properties";
  diagram.addEventListener("diagramengine:workspace-panel", event => {
    const next = workspacePreferences({dock:event.detail}).dock;
    if (!next || settings.dock === next) return;
    settings.dock = diagram.dataset.studioPanel = next;
    persist(settings);
  });
  const split = workspace.querySelector("#workspace-divider");
  const compactSplit = matchMedia("(max-width: 720px)");
  const compactCompare = matchMedia("(max-width: 600px)");
  const stacked = () => (workspace.dataset.mode === "reference" ? compactCompare : compactSplit).matches;
  const restored = new WeakSet();
  let dragging;
  const visual = diagram.closest("#visual-pane");
  const preview = visual.querySelector("#reconstruction-preview-diagram");
  if (preview) {
    preview.dataset.studioPanel = "closed";
    preview.addEventListener("diagramengine:workspace-panel", event => {
      const next = workspacePreferences({dock:event.detail}).dock;
      if (next) preview.dataset.studioPanel = next;
    });
  }
  const primaryPane = () => workspace.dataset.mode === "reference" ? "reference-pane" : "code-pane";
  const axis = () => stacked() ? "y" : "x";
  const paneKey = () => workspace.dataset.mode + (stacked() ? "Height" : "Width");
  const maximum = element => {
    if (isProperties(element)) return 95;
    if (!stacked()) return 65;
    return workspace.dataset.mode === "reference" ? 36 : 52;
  };
  const valueFor = element => Math.min(maximum(element), settings[settingFor(element)]);

  function syncDivider() {
    for (const divider of visual.querySelectorAll(".de-properties-divider")) {
      divider.setAttribute("aria-valuenow", String(valueFor(divider)));
    }
  }
  function position() {
    const key = paneKey();
    if (key in settings) {
      workspace.style.setProperty("--workspace-leading", valueFor(split) + "%");
      split.setAttribute("aria-controls", primaryPane());
      split.setAttribute("aria-orientation", stacked() ? "horizontal" : "vertical");
      split.setAttribute("aria-valuemax", String(maximum(split)));
      split.setAttribute("aria-valuenow", String(valueFor(split)));
    }
    visual.style.setProperty("--properties-size", settings.properties + "%");
    visual.style.setProperty("--dock-height", settings.propertiesHeight + "%");
    syncDivider();
    editor.requestMeasure();
  }

  function restoreSections() {
    visual.querySelectorAll("details[data-workspace-section]").forEach(section => {
      if (restored.has(section)) return;
      restored.add(section);
      const key = section.dataset.workspaceSection;
      if (Object.hasOwn(settings.sections, key)) section.open = settings.sections[key];
    });
    syncDivider();
  }
  const topology = new MutationObserver(records => {
    if (records.some(record => !record.target.closest?.(".de-canvas"))) restoreSections();
  });
  topology.observe(visual, {subtree: true, childList: true, attributes:true, attributeFilter:["data-dock"]});
  visual.addEventListener("toggle", event => {
    const key = event.target.dataset?.workspaceSection;
    if (!key || settings.sections[key] === event.target.open) return;
    settings.sections[key] = event.target.open;
    persist(settings);
  }, true);

  function choose(mode, save) {
    settings.mode = mode;
    workspace.dataset.mode = mode;
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    position();
    onModeChange();
    if (save) persist(settings);
  }
  for (const button of buttons) button.onclick = () => choose(button.dataset.mode, true);
  compactSplit.addEventListener("change", position);
  compactCompare.addEventListener("change", position);

  const isProperties = element => element.classList.contains("de-properties-divider");
  const isDivider = element => element === split || isProperties(element);
  const bottom = element => element.parentElement.dataset.dock === "bottom";
  const settingFor = element => isProperties(element) ? bottom(element) ? "propertiesHeight" : "properties" : paneKey();
  function resize(element, value, save = false) {
    const key = settingFor(element);
    if (!Object.hasOwn(settings, key)) return;
    const next = Math.max(5, Math.min(maximum(element), Math.round(value)));
    if (next === settings[key]) return;
    settings[key] = next;
    position();
    if (save) persist(settings);
  }
  workspace.addEventListener("keydown", event => {
    const element = event.target;
    if (!isDivider(element)) return;
    const horizontal = isProperties(element) ? !bottom(element) : axis() === "x";
    const value = valueFor(element);
    const magnitude = event.shiftKey ? 10 : 2;
    const direction = isProperties(element) ? -1 : 1;
    if (event.key === "Home") resize(element, 5, true);
    else if (event.key === "End") resize(element, maximum(element), true);
    else if (event.key === (horizontal ? "ArrowLeft" : "ArrowUp")) resize(element, value - magnitude * direction, true);
    else if (event.key === (horizontal ? "ArrowRight" : "ArrowDown")) resize(element, value + magnitude * direction, true);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  workspace.addEventListener("pointerdown", event => {
    const element = event.target;
    if (!isDivider(element) || event.button !== 0 || dragging) return;
    element.setPointerCapture(event.pointerId);
    element.setAttribute("data-dragging", "");
    dragging = {element, pointer: event.pointerId, rect: (isProperties(element) ? element.parentElement : workspace).getBoundingClientRect()};
  });
  function move(event) {
    if (dragging?.pointer !== event.pointerId) return;
    const {element, rect} = dragging;
    const ratio = isProperties(element) ? bottom(element) ? (rect.bottom - event.clientY) / rect.height :
      (rect.right - event.clientX) / rect.width :
      axis() === "x" ? (event.clientX - rect.left) / rect.width : (event.clientY - rect.top) / rect.height;
    if (Number.isFinite(ratio)) resize(element, ratio * 100);
  }
  workspace.addEventListener("pointermove", move);
  workspace.addEventListener("pointerup", move);
  workspace.addEventListener("lostpointercapture", event => {
    if (dragging?.pointer !== event.pointerId) return;
    dragging.element.removeAttribute("data-dragging");
    dragging = undefined;
    persist(settings);
  });

  choose(settings.mode, false);
}
