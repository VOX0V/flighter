const provider = document.querySelector("select[name=provider]");
if (provider) {
  const update = () => document.querySelectorAll("[data-source]").forEach((node) => {
    node.hidden = node.dataset.source !== provider.value;
  });
  provider.addEventListener("change", update);
  update();
}
