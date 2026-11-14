export function attachTableAuthoring({workspace, receive, flush}) {
  const at = id => document.getElementById(id);
  const dialog = at("table-settings"), title = at("table-title"), density = at("table-density");
  const theme = at("table-theme");
  const fields = at("table-fields"), build = at("table-build"), status = at("table-status"), problem = at("table-problem");
  const features = [...at("table-interactions").querySelectorAll("input")];
  let project, panel, input, ready = false, busy = false;

  function lock(value) {
    busy = value;
    fields.disabled = build.disabled = value || !ready;
    at("table-export").disabled = value || !panel;
    at("table-import").disabled = at("table-close").disabled = value;
  }

  async function action(task) {
    if (busy) return;
    problem.textContent = "";
    lock(true);
    try { await task(); }
    catch (error) { status.textContent = ""; problem.textContent = error.message || String(error); }
    finally { lock(false); }
  }

  function showData(info) {
    const {metadata, recipe} = info;
    at("table-dataset").textContent = info.name + " · " + metadata.rows.toLocaleString() + " rows";
    const rows = metadata.columns.map(({name, type}) => {
      const li = document.createElement("li");
      li.textContent = name + " · " + type;
      return li;
    });
    at("table-columns").replaceChildren(...rows);
    theme.replaceChildren(new Option("Use current or default", ""),
      ...metadata.tableThemes.map(name => new Option(name, name)));
    theme.value = recipe?.theme ?? "";
    if (recipe) {
      title.value = recipe.title;
      density.value = recipe.density;
      for (const feature of features) feature.checked = recipe.interactions[feature.dataset.feature];
    }
    ready = true;
  }

  function open(id = null) {
    project = workspace();
    panel = id;
    input = null;
    ready = false;
    title.value = "";
    density.value = "comfortable";
    theme.replaceChildren(new Option("Use current or default", ""));
    for (const feature of features) feature.checked = true;
    at("table-dataset").textContent = "Choose a prepared UTF-8 CSV.";
    at("table-columns").replaceChildren();
    problem.textContent = status.textContent = "";
    build.textContent = id ? "Update table" : "Add table";
    lock(false);
    dialog.showModal();
    if (id) void action(async () => showData(await window.studio.inspectAuthoredTable(id, project.token)));
    else at("table-import").focus();
  }

  at("table-author").onclick = () => open();
  at("table-export").onclick = () => action(async () => {
    const folder = await window.studio.exportAuthoredComponent(panel, project.token, project.board);
    if (folder) status.textContent = "Native component exported to " + folder;
  });
  at("table-close").onclick = () => { if (!busy) dialog.close(); };
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  at("table-import").onclick = () => action(async () => {
    const info = await window.studio.importPlotData(project.token);
    if (info) {
      input = info.input;
      showData(info);
    }
  });
  at("table-form").onsubmit = event => {
    event.preventDefault();
    const recipe = {title: title.value, density: density.value,
      ...(theme.value ? {theme: theme.value} : {}),
      interactions: Object.fromEntries(features.map(item => [item.dataset.feature, item.checked]))};
    return action(async () => {
      await flush();
      status.textContent = "Rendering with TableEngine…";
      const result = await window.studio.buildTable(recipe, panel, input, project.token, project.board);
      panel = result.id;
      await receive(result.state);
      project = workspace();
      build.textContent = "Update table";
      status.textContent = "Table ready. Save to keep it.";
      if (result.previewTrusted) await window.studio.viewPublication();
    });
  };
  return open;
}
