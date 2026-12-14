(() => {
  const search = document.querySelector("#atlas-query");
  if (search) {
    const groups = [...document.querySelectorAll(".tiles")];
    const filter = () => {
      const words = search.value.toLowerCase().trim().split(/\s+/);
      let count = 0;
      for (const group of groups) {
        const title = group.previousElementSibling;
        let visible = 0;
        for (const item of group.children) {
          const haystack = [title.textContent, item.textContent, item.querySelector("a").href].join(" ").toLowerCase();
          item.hidden = !words.every(word => haystack.includes(word));
          if (!item.hidden) visible++;
        }
        title.hidden = group.hidden = !visible;
        count += visible;
      }
      document.querySelector("#atlas-count").textContent = count ? count + " of 25 examples" : "No examples found. Try pump or network.";
    };
    search.oninput = filter;
    filter();
  }
  for (const panel of document.querySelectorAll(".inventory")) {
    const field = panel.querySelector("input");
    const filter = () => {
      let count = 0;
      for (const row of panel.querySelectorAll("tbody tr")) {
        row.hidden = !row.textContent.toLowerCase().includes(field.value.trim().toLowerCase());
        if (!row.hidden) count++;
      }
      panel.querySelector("output").textContent = count + " matching records";
    };
    field.oninput = filter;
    filter();
  }
})();
