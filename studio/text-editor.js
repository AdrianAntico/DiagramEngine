export function attachTextAuthoring({workspace, receive, flush}) {
  const at = id => document.getElementById(id);
  const dialog = at("text-settings"), blocks = at("text-blocks"), title = at("text-title");
  const typography = [...at("text-typography").querySelectorAll("[data-text-type]")];
  const status = at("text-status"), problem = at("text-problem"), build = at("text-build");
  const types = {heading: "Heading", paragraph: "Paragraph", emphasis: "Bold paragraph",
    code: "Code", equation: "LaTeX equation"};
  let project, panel, pending = false;
  let draft = [];
  function render() {
    blocks.replaceChildren();
    draft.forEach((block, index) => {
      const item = document.createElement("fieldset"), legend = document.createElement("legend");
      legend.textContent = "Block " + (index + 1);
      const kind = document.createElement("select"), contents = document.createElement("textarea");
      kind.setAttribute("aria-label", "Block " + (index + 1) + " type");
      contents.setAttribute("aria-label", "Block " + (index + 1) + " content");
      kind.replaceChildren(...Object.entries(types).map(([key, label]) => new Option(label, key)));
      kind.value = block.kind;
      contents.value = block.text;
      contents.maxLength = 10000;
      contents.rows = 3;
      contents.required = true;
      kind.onchange = () => { block.kind = kind.value; };
      contents.oninput = () => { block.text = contents.value; };
      const tools = document.createElement("div");
      tools.className = "text-order";
      for (const [label, offset] of [["Move up", -1], ["Move down", 1], ["Remove", 0]]) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.setAttribute("aria-label", label + " block " + (index + 1));
        button.disabled = offset ? !draft[index + offset] : draft.length < 2;
        button.onclick = () => {
          if (offset) [draft[index], draft[index + offset]] = [draft[index + offset], draft[index]];
          else draft.splice(index, 1);
          render();
          blocks.children[Math.min(draft.length - 1, index + offset)]?.querySelector("textarea").focus();
        };
        tools.append(button);
      }
      item.append(legend, kind, contents, tools);
      blocks.append(item);
    });
    at("text-add").disabled = draft.length >= 40;
  }

  async function action(task) {
    if (pending) return;
    problem.textContent = "";
    pending = true;
    at("text-export").disabled = true;
    at("text-form").setAttribute("aria-busy", "true");
    for (const field of [title, blocks, at("text-add"), at("text-close"), build, ...typography]) {
      if (field === blocks) field.inert = true;
      else field.disabled = true;
    }
    try { await task(); }
    catch (error) { status.textContent = ""; problem.textContent = error.message || String(error); }
    finally {
      at("text-form").removeAttribute("aria-busy");
      for (const field of [title, at("text-close"), build, ...typography]) field.disabled = false;
      at("text-add").disabled = draft.length >= 40;
      blocks.inert = false;
      pending = false;
      at("text-export").disabled = !panel;
    }
  }

  function open(id = null) {
    project = workspace();
    panel = id;
    at("text-export").disabled = !panel;
    title.value = "";
    for (const field of typography) field.value = "";
    at("text-typography").parentElement.open = false;
    status.textContent = "";
    problem.textContent = "";
    draft = [{kind: "paragraph", text: ""}];
    render();
    dialog.showModal();
    build.textContent = id ? "Update text" : "Add text";
    if (id) void action(async () => {
      const recipe = await window.studio.inspectAuthoredText(id, project.token);
      title.value = recipe.title;
      for (const field of typography)
        field.value = recipe.TypographyParams?.[field.dataset.textType] ?? "";
      draft = recipe.blocks;
      render();
    });
    else title.focus();
  }

  at("text-author").onclick = () => open();
  at("text-export").onclick = () => action(async () => {
    const folder = await window.studio.exportAuthoredComponent(panel, project.token, project.board);
    if (folder) status.textContent = "Native component exported to " + folder;
  });
  at("text-close").onclick = () => { if (!pending) dialog.close(); };
  dialog.addEventListener("cancel", event => { if (pending) event.preventDefault(); });
  at("text-add").onclick = () => {
    draft.push({kind: "paragraph", text: ""});
    render();
    blocks.lastElementChild.querySelector("textarea").focus();
  };
  at("text-form").onsubmit = event => {
    event.preventDefault();
    void action(async () => {
      await flush();
      status.textContent = "Rendering with TextEngine…";
      const styles = Object.fromEntries(typography.filter(field => field.value)
        .map(field => [field.dataset.textType, field.type === "number" ? field.valueAsNumber : field.value]));
      const result = await window.studio.buildText(
        {title: title.value, blocks: draft, TypographyParams: styles}, panel, project.token, project.board);
      panel = result.id;
      await receive(result.state);
      project = workspace();
      draft = (await window.studio.inspectAuthoredText(panel, project.token)).blocks;
      render();
      build.textContent = "Update text";
      status.textContent = "Text ready. Save to keep it.";
      if (result.previewTrusted) await window.studio.viewPublication();
    });
  };
  return open;
}
