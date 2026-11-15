// Apply the installed TableEngine payload only when the retained grid schema
// and exact data stay the same. Header and column-definition edits refresh it.
export async function patchMountedTableDisplay(viewer, panel, source) {
  const payload = JSON.stringify({id: panel.id, table: panel.table_id, source});
  return viewer.executeJavaScript(`
    (async ({id, table, source}) => {
      const panel = [...document.querySelectorAll("[data-component]")].find(node => node.dataset.component === id);
      if (panel?.dataset.status !== "ready") return false;
      const frame = panel.querySelector("iframe"), doc = frame?.contentDocument;
      const owner = frame?.contentWindow?.TableEngineGrid;
      const api = owner?.api(table), slot = doc?.getElementById(table + "-payload");
      if (!api || typeof owner.update !== "function" || !slot || slot.textContent.length > 8 * 1024 * 1024) return false;
      const url = new URL(source, location.href);
      if (url.origin !== location.origin) return false;
      const response = await fetch(url);
      const limit = 8 * 1024 * 1024;
      const length = Number(response.headers.get("Content-Length"));
      if (!response.ok || !length || length > limit) return false;
      const incoming = new DOMParser().parseFromString(await response.text(), "text/html").getElementById(table + "-payload");
      if (!incoming || frame.contentDocument !== doc || owner.api(table) !== api) return false;
      const {text: before, ...oldControls} = JSON.parse(slot.textContent);
      const next = JSON.parse(incoming.textContent);
      const {text: after, ...newControls} = next;
      if (!before || !after || JSON.stringify(oldControls) !== JSON.stringify(newControls)) return false;
      let witness;
      for (const column of next.columns) {
        const index = before[column.id]?.findIndex((value, index) => value !== after[column.id]?.[index]) ?? -1;
        if (index < 0) continue;
        witness = {field: column.field, id: String(next.ids[index]), value: after[column.id][index]};
        break;
      }
      if (!witness || owner.update(table, next) !== api ||
          api.getRowNode(witness.id)?.data?.[witness.field]?.t !== witness.value) return false;
      slot.textContent = incoming.textContent;
      return owner.api(table) === api && frame.contentDocument === doc;
    })(${payload})`);
}
