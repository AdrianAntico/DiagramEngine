// Choose the workspace appearance before styles paint; never edit a diagram.
(() => {
  let saved;
  try { saved = localStorage.getItem("studio-appearance"); } catch {}
  document.documentElement.dataset.appearance = saved === "dark" ||
    saved !== "light" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
})();
