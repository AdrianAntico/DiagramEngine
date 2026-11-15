export function attachPlotAuthoring({workspace, receive, viewBoard, flush, announce}) {
  const at = id => document.getElementById(id);
  const dialog = at("plot-settings"), fields = at("plot-fields");
  const family = at("plot-family"), theme = at("plot-theme"), title = at("plot-title");
  const build = at("plot-build"), status = at("plot-status"), problem = at("plot-problem");
  const mapping = at("plot-mappings"), parameters = at("plot-parameters");
  let project, data, input = null, active = null, busy = false;

  function choices(select, items) {
    select.replaceChildren(...items.map(([name, label]) => new Option(label, name)));
  }

  function setBusy(value) {
    busy = value;
    fields.disabled = value || !data;
    build.disabled = fields.disabled;
    for (const id of ["plot-import", "plot-close", "plot-inspect", "plot-export"])
      at(id).disabled = value;
  }

  async function action(task) {
    if (busy) return;
    problem.textContent = "";
    setBusy(true);
    try { await task(); }
    catch (error) { status.textContent = ""; problem.textContent = error.message || String(error); }
    finally { setBusy(false); }
  }

  function labelled(text, control) {
    const label = document.createElement("label");
    label.append(text, control);
    control.setAttribute("aria-label", text);
    return label;
  }

  function controls(descriptor, initial, labels = []) {
    const section = document.createElement("details"), name = document.createElement("summary");
    const path = [...labels, descriptor.name];
    const labelsByComponent = {
      TitleParams: "Title", TextStyleParams: "Typography",
      AxisParams: "Axis", AxisLabelParams: "Axis labels",
      DisplayParams: "Grouped display", LineStyleParams: "Line styling",
      ItemStyleParams: "Mark styling", AreaStyleParams: "Fill styling",
      GridParams: "Plot margins", TooltipParams: "Tooltip", LegendParams: "Legend",
    };
    name.textContent = labelsByComponent[descriptor.name] ?? descriptor.name;
    if (descriptor.name === "AxisParams" || descriptor.name === "DisplayParams") {
      const hint = document.createElement("p");
      hint.textContent = descriptor.name === "AxisParams"
        ? "Choose an axis to change its title, labels or limits."
        : "With a group field, show one chart with grouped series or a panel for each group.";
      section.append(name, hint);
    } else section.append(name);
    for (const field of descriptor.fields) {
      if (field.component) {
        section.append(controls(field.component, initial[field.name] ?? {}, path));
        continue;
      }
      let control;
      if (field.kind === "enum" || field.kind === "bool") {
        control = document.createElement("select");
        const options = field.kind === "bool" ? ["true", "false"] : field.choices;
        choices(control, [["", "Default"], ...options.map(option => [option, option])]);
      } else {
        control = document.createElement("input");
        control.type = field.kind === "number" ? "number" : "text";
        if (control.type === "number") control.step = "any";
        else control.maxLength = 200;
        control.placeholder = field.kind === "size" ? "Default, px or percent" : "Default";
      }
      control.dataset.plotParam = [...path, field.name].join(".");
      control.dataset.kind = field.kind;
      control.value = initial[field.name] ?? "";
      const label = labelled(field.name, control);
      const hint = document.createElement("small");
      hint.textContent = field.default === "UNSET" ? "Uses the chart or theme default" : "Default " + field.default;
      hint.title = field.type;
      hint.id = "plot-hint-" + control.dataset.plotParam.replaceAll(".", "-");
      control.setAttribute("aria-describedby", hint.id);
      label.append(hint);
      label.dataset.setting = [...path, field.name].join(" ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
      section.append(label);
    }
    return section;
  }

  function extraSeries(numericColumns, current, axes) {
    const section = document.createElement("details"), summary = document.createElement("summary");
    const rows = document.createElement("div"), add = document.createElement("button");
    section.className = "plot-series";
    rows.className = "plot-series-grid";
    summary.textContent = "Additional series and axes";
    add.type = "button";
    add.textContent = "Add Y column";
    const axis = name => {
      const field = document.createElement("select");
      field.dataset.plotAxis = "";
      choices(field, [["0", "Primary"], ["1", "Secondary"]]);
      return labelled(name, field);
    };
    const first = axis("First Y axis");
    first.querySelector("select").value = String(axes[0] ?? 0);
    section.append(summary, first, rows, add);
    function addSeries(value = "", selectedAxis = 0) {
      const row = document.createElement("div"), field = document.createElement("select");
      const axisLabel = axis("Y axis"), remove = document.createElement("button");
      const fieldLabel = labelled("Additional Y field", field);
      field.dataset.extraY = "";
      field.required = true;
      choices(field, [["", "Choose a column"], ...numericColumns.map(column => [column.name, column.name])]);
      field.value = value;
      axisLabel.querySelector("select").value = String(selectedAxis);
      remove.type = "button";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove this Y column");
      remove.onclick = () => { row.remove(); add.disabled = false; add.focus(); };
      row.append(fieldLabel, axisLabel, remove);
      rows.append(row);
      add.disabled = rows.children.length >= 7;
      return field;
    }
    add.onclick = () => addSeries().focus();
    current.forEach((name, i) => addSeries(name, axes[i + 1]));
    section.open = current.length > 0 || axes.some(Boolean);
    return section;
  }

  function showFamily(recipe = {}) {
    const chart = data.families.find(item => item.name === family.value);
    mapping.replaceChildren();
    parameters.replaceChildren();
    if (!chart) return;
    for (const role of chart.fields) {
      const field = document.createElement("select"), optional = role === "group";
      const numeric = chart.numeric.includes(role);
      field.dataset.role = role;
      field.required = !optional;
      choices(field, [["", optional ? "No grouping" : "Choose a column"], ...data.columns
        .filter(column => !numeric || column.numeric)
        .map(column => [column.name, column.name + " / " + column.type])]);
      const value = recipe.mappings?.[role];
      field.value = Array.isArray(value) ? value[0] : value ?? "";
      const label = (role === "x" || role === "y" ? role.toUpperCase() : role[0].toUpperCase() + role.slice(1)) + " field";
      mapping.append(labelled(label, field));
    }
    if (chart.multiY) mapping.append(extraSeries(data.columns.filter(column => column.numeric),
      Array.isArray(recipe.mappings?.y) ? recipe.mappings.y.slice(1) : [], recipe.mappings?.y_axis ?? []));
    for (const descriptor of chart.components)
      parameters.append(controls(descriptor, recipe.components?.[descriptor.name] ?? {}));
    at("plot-search").value = "";
  }

  function showData(info) {
    data = info.metadata;
    at("plot-dataset").textContent = info.name + " / " + data.rows.toLocaleString() + " rows / " + data.columns.length + " columns";
    choices(family, data.families.map(item => [item.name, item.label]));
    choices(theme, data.themes.map(item => [item, item[0].toUpperCase() + item.slice(1)]));
    if (info.recipe) {
      family.value = info.recipe.family;
      theme.value = info.recipe.theme;
      title.value = info.recipe.title;
    }
    showFamily(info.recipe);
  }

  function open(id = null) {
    project = workspace();
    data = null;
    active = id;
    input = null;
    title.value = "";
    status.textContent = "";
    problem.textContent = "";
    at("plot-dataset").textContent = "Choose a prepared UTF-8 CSV.";
    at("plot-native").hidden = !id;
    at("plot-option").hidden = true;
    at("plot-option").textContent = "";
    mapping.replaceChildren();
    parameters.replaceChildren();
    setBusy(false);
    dialog.showModal();
    build.textContent = id ? "Update chart" : "Add chart";
    if (id) {
      void action(async () => showData(await window.studio.inspectAuthoredPlot(id, project.token)));
    } else at("plot-import").focus();
  }

  at("plot-author").onclick = () => open();
  at("plot-close").onclick = () => { if (!busy) dialog.close(); };
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  at("plot-import").onclick = () => action(async () => {
    const next = await window.studio.importPlotData(project.token);
    if (next) {
      const mappings = Object.fromEntries([...mapping.querySelectorAll("select[data-role]")]
      .filter(el => el.value).map(el => [el.dataset.role, el.value]));
    const extra = [...mapping.querySelectorAll("[data-extra-y]")].map(field => field.value);
    const axes = [...mapping.querySelectorAll("[data-plot-axis]")].map(field => Number(field.value));
    if (extra.length) mappings.y = [mappings.y, ...extra];
    if (axes.some(Boolean)) mappings.y_axis = axes;
      const current = {family: family.value, title: title.value, theme: theme.value, mappings, components: {}};
      input = next.input;
      showData({...next, recipe: data ? current : null});
    }
  });
  family.onchange = () => showFamily();
  at("plot-search").oninput = event => {
    const query = event.target.value.trim().toLowerCase();
    const terms = query.split(/\s+/).filter(Boolean);
    for (const label of parameters.querySelectorAll("[data-setting]"))
      label.hidden = !terms.every(term => label.dataset.setting.includes(term));
    for (const group of [...parameters.querySelectorAll("details")].reverse()) {
      group.hidden = !group.querySelector("[data-setting]:not([hidden])");
      if (query && !group.hidden) group.open = true;
    }
  };

  at("plot-form").onsubmit = event => {
    event.preventDefault();
    if (!data || busy) return;
    const mappings = Object.fromEntries([...mapping.querySelectorAll("select[data-role]")]
      .filter(el => el.value).map(el => [el.dataset.role, el.value]));
    const extra = [...mapping.querySelectorAll("[data-extra-y]")].map(field => field.value);
    const axes = [...mapping.querySelectorAll("[data-plot-axis]")].map(field => Number(field.value));
    if (extra.length) mappings.y = [mappings.y, ...extra];
    if (axes.some(Boolean)) mappings.y_axis = axes;
    const components = {};
    for (const control of parameters.querySelectorAll("[data-plot-param]")) {
      if (!control.value) continue;
      const path = control.dataset.plotParam.split("."), name = path.pop();
      let branch = components;
      for (const key of path) branch = branch[key] ??= {};
      const kind = control.dataset.kind, value = control.value;
      branch[name] = kind === "bool" ? value === "true" :
        kind === "number" || (kind === "size" && /^-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/.test(value)) ? Number(value) : value;
    }
    const recipe = {family: family.value, theme: theme.value, title: title.value, mappings, components};
    return action(async () => {
      await flush();
      status.textContent = "Rendering with PlotEngine…";
      const result = await window.studio.buildPlot(recipe, active, input, project.token, project.board);
      active = result.id;
      await receive(result.state);
      project = workspace();
      at("plot-native").hidden = false;
      at("plot-option").hidden = true;
      build.textContent = "Update chart";
      status.textContent = "Chart ready. Save to keep it.";
      try { if (result.previewTrusted) await viewBoard(); }
      catch { announce("Chart is ready. Use View board to open the preview."); }
    });
  };

  at("plot-inspect").onclick = () => action(async () => {
    const raw = await window.studio.inspectPlotOptions(active, project.token);
    const output = at("plot-option");
    output.textContent = JSON.stringify(JSON.parse(raw), null, 2);
    output.hidden = false;
  });
  at("plot-export").onclick = () => action(async () => {
    const folder = await window.studio.exportAuthoredComponent(active, project.token, project.board);
    if (folder) status.textContent = "Native chart, HTML, CSV, R and Python saved in " + folder;
  });
  return open;
}
