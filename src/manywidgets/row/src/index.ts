import { mountChild, widget } from "@manywidgets/core";

export default widget(async ({ model, el, host, cleanup }) => {
  // theme=/style= on a container: the --mw-* vars are set on `el` and cascade
  // to every child mounted below.
  const container = document.createElement("div");
  container.className = "manywidgets-row";
  el.appendChild(container);

  let cleanups: Array<() => void> = [];

  function applyStyle(): void {
    container.style.display = "flex";
    container.style.flexDirection = "row";
    container.style.flexWrap = "wrap";
    container.style.gap = model.get("gap") || "8px";
    container.style.alignItems = model.get("align") || "stretch";
  }

  async function build(): Promise<void> {
    cleanups.forEach((d) => d());
    cleanups = [];
    container.replaceChildren();
    const refs = model.get("children") || [];
    for (const ref of refs) {
      const cell = document.createElement("div");
      cell.className = "manywidgets-row__cell";
      container.appendChild(cell);
      cleanups.push(await mountChild({ model: model.model, host }, ref, cell));
    }
  }

  applyStyle();
  await build();

  model.on("gap align", applyStyle);
  model.on("children", () => void build());
  cleanup(() => cleanups.forEach((d) => d()));
});
