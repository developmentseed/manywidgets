import { type RenderArgs, asNumber, getWidget, mountChild, widget } from "@manywidgets/core";

function columnsTracks(columns: number | string): string {
  if (typeof columns === "string") return columns;
  return `repeat(${Math.max(1, columns || 1)}, minmax(0, 1fr))`;
}

async function placementFor(
  args: RenderArgs,
  ref: string,
): Promise<{ colSpan: number; rowSpan: number; area: string }> {
  const handle = await getWidget(args, ref).catch(() => null);
  return {
    colSpan: Math.max(1, asNumber(handle?.get("col_span"), 1)),
    rowSpan: Math.max(1, asNumber(handle?.get("row_span"), 1)),
    area: (handle?.get("area") as string) || "",
  };
}

export default widget(async ({ model, el, host, cleanup }) => {
  // theme=/style= on a container: the --mw-* vars are set on `el` and cascade
  // to every child mounted below.
  const args: RenderArgs = { model: model.model, host };
  const container = document.createElement("div");
  container.className = "manywidgets-grid";
  el.appendChild(container);

  let cleanups: Array<() => void> = [];

  function applyStyle(): void {
    const areas = model.get("template_areas") || "";
    container.style.display = "grid";
    container.style.gridTemplateColumns = columnsTracks(model.get("columns"));
    container.style.gridTemplateAreas = areas || "";
    container.style.gridTemplateRows = model.get("template_rows") || "";
    container.style.height = model.get("height") || "";
    container.style.gap = model.get("gap") || "8px";
  }

  async function build(): Promise<void> {
    cleanups.forEach((d) => d());
    cleanups = [];
    container.replaceChildren();
    const refs = model.get("children") || [];
    for (const ref of refs) {
      const cell = document.createElement("div");
      cell.className = "manywidgets-grid__cell";
      const { colSpan, rowSpan, area } = await placementFor(args, ref);
      if (area) {
        cell.style.gridArea = area;
      } else {
        if (colSpan > 1) cell.style.gridColumn = `span ${colSpan}`;
        if (rowSpan > 1) cell.style.gridRow = `span ${rowSpan}`;
      }
      container.appendChild(cell);
      cleanups.push(await mountChild(args, ref, cell));
    }
  }

  applyStyle();
  await build();

  model.on("columns gap template_areas template_rows height", applyStyle);
  model.on("children", () => void build());
  cleanup(() => cleanups.forEach((d) => d()));
});
