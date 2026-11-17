import {workspacePreferences} from "./workspace-preferences.mjs";

export function bindWorkspace({workspace, diagram, buttons, editor, initial, persist}) {
  const settings = workspacePreferences(initial);
  diagram.dataset.studioPanel = settings.dock ?? "properties";
  diagram.addEventListener("diagramengine:workspace-panel", event => {
    const next = workspacePreferences({dock:event.detail}).dock;
    if (!next || settings.dock === next) return;
    settings.dock = diagram.dataset.studioPanel = next;
    persist(settings);
  });
  const split = workspace.querySelector("#workspace-divider");
  const compact = matchMedia("(max-width: 820px)");
  const restored = new WeakSet();
  let pending, dragging;
  const visual = diagram.closest("#visual-pane");
  const primaryPane = () => workspace.dataset.mode === "reference" ? "reference-pane" : "code-pane";
  const axis = () => compact.matches ? "y" : "x";
  const paneKey = () => workspace.dataset.mode + (compact.matches ? "Height" : "Width");

  const frame = new ResizeObserver(scheduleMeasure);
  frame.observe(workspace);
  const observed = new Set();
  function scheduleMeasure() {
    if (pending === undefined) pending = requestAnimationFrame(measure);
  }
  function measure() {
    pending = undefined;
    const app = diagram.querySelector(".de-desktop-workspace");
    const chrome = app ? [...app.children].filter(child => !child.classList.contains("de-workspace") &&
      !["absolute", "fixed"].includes(getComputedStyle(child).position) && child.tagName !== "DIALOG") : [];
    for (const child of observed) if (!chrome.includes(child)) {
      frame.unobserve(child);
      observed.delete(child);
    }
    for (const child of chrome) if (!observed.has(child)) {
      observed.add(child);
      frame.observe(child);
    }
    const height = workspace.clientHeight;
    workspace.style.setProperty("--workspace-height", height + "px");
    // The canvas gets the available viewport below the current editor controls.
    // A tall inspector grows the workspace without making the canvas as tall as the form.
    const stackedSplit = compact.matches && ["split", "reference"].includes(workspace.dataset.mode);
    if (stackedSplit) workspace.style.setProperty("--workspace-leading-block",
      Math.round(height * settings[paneKey()] / 100) + "px");
    const leading = stackedSplit ? document.getElementById(primaryPane()).getBoundingClientRect().height : 0;
    const gap = stackedSplit ? split.getBoundingClientRect().height : 0;
    const panelHeight = height - leading - gap;
    const style = getComputedStyle(visual);
    const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const outer = app ? app.offsetHeight - app.clientHeight : 0;
    const controls = chrome.reduce((total, item) => total + item.getBoundingClientRect().height, 0);
    visual.style.setProperty("--canvas-space", Math.max(0, Math.floor(panelHeight - padding - outer - controls)) + "px");
    syncDivider();
  }

  function syncDivider() {
    const divider = diagram.querySelector(".de-properties-divider");
    if (!divider) return;
    divider.setAttribute("aria-valuenow", String(settings[settingFor(divider)]));
  }
  function position() {
    const key = paneKey();
    if (key in settings) {
      workspace.style.setProperty("--workspace-leading", settings[key] + "%");
      split.setAttribute("aria-controls", primaryPane());
      split.setAttribute("aria-orientation", compact.matches ? "horizontal" : "vertical");
      split.setAttribute("aria-valuenow", String(settings[key]));
    }
    visual.style.setProperty("--properties-size", settings.properties + "%");
    visual.style.setProperty("--dock-height", settings.propertiesHeight + "%");
    syncDivider();
    scheduleMeasure();
    editor.requestMeasure();
  }

  function restoreSections() {
    diagram.querySelectorAll("details[data-workspace-section]").forEach(section => {
      if (restored.has(section)) return;
      restored.add(section);
      const key = section.dataset.workspaceSection;
      if (Object.hasOwn(settings.sections, key)) section.open = settings.sections[key];
    });
    syncDivider();
  }
  const topology = new MutationObserver(records => {
    if (records.some(record => !record.target.closest?.(".de-canvas"))) {
      scheduleMeasure();
      restoreSections();
    }
  });
  topology.observe(diagram, {subtree: true, childList: true, attributes:true, attributeFilter:["data-dock"]});
  diagram.addEventListener("toggle", event => {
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
    if (save) persist(settings);
  }
  for (const button of buttons) button.onclick = () => choose(button.dataset.mode, true);
  compact.addEventListener("change", position);

  const isProperties = element => element.classList.contains("de-properties-divider");
  const isDivider = element => element === split || isProperties(element);
  const bottom = element => element.parentElement.dataset.dock === "bottom";
  const settingFor = element => isProperties(element) ? bottom(element) ? "propertiesHeight" : "properties" : paneKey();
  function resize(element, value, save = false) {
    const key = settingFor(element);
    if (!Object.hasOwn(settings, key)) return;
    const next = Math.max(5, Math.min(95, Math.round(value)));
    if (next === settings[key]) return;
    settings[key] = next;
    position();
    if (save) persist(settings);
  }
  workspace.addEventListener("keydown", event => {
    const element = event.target;
    if (!isDivider(element)) return;
    const horizontal = isProperties(element) ? !bottom(element) : axis() === "x";
    const key = settingFor(element);
    const magnitude = event.shiftKey ? 10 : 2;
    const direction = isProperties(element) ? -1 : 1;
    if (event.key === "Home") resize(element, 5, true);
    else if (event.key === "End") resize(element, 95, true);
    else if (event.key === (horizontal ? "ArrowLeft" : "ArrowUp")) resize(element, settings[key] - magnitude * direction, true);
    else if (event.key === (horizontal ? "ArrowRight" : "ArrowDown")) resize(element, settings[key] + magnitude * direction, true);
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
