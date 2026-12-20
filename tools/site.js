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
})();
