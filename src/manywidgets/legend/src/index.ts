import { widget } from "@manywidgets/core";

type Color = string | number[];
type Entry = [Color, string];

function toCss(color: Color): string {
  if (typeof color === "string") return color;
  if (Array.isArray(color)) {
    const [r, g, b, a] = color;
    if (color.length >= 4) return `rgba(${r}, ${g}, ${b}, ${(a as number) / 255})`;
    return `rgb(${r}, ${g}, ${b})`;
  }
  return "transparent";
}

export default widget(({ model, el }) => {
  const container = document.createElement("div");
  container.className = "manywidgets-legend";

  const titleEl = document.createElement("div");
  titleEl.className = "manywidgets-legend__title";

  const list = document.createElement("ul");
  list.className = "manywidgets-legend__list";

  container.appendChild(titleEl);
  container.appendChild(list);
  el.appendChild(container);

  function update(): void {
    const title = model.get("title") || "";
    titleEl.textContent = title;
    titleEl.style.display = title ? "" : "none";

    list.replaceChildren();
    for (const entry of (model.get("entries") || []) as Entry[]) {
      const [color, label] = entry;
      const li = document.createElement("li");
      li.className = "manywidgets-legend__item";
      const swatch = document.createElement("span");
      swatch.className = "manywidgets-legend__swatch";
      swatch.style.background = toCss(color);
      const text = document.createElement("span");
      text.className = "manywidgets-legend__label";
      text.textContent = String(label);
      li.appendChild(swatch);
      li.appendChild(text);
      list.appendChild(li);
    }
  }

  update();
  model.on("entries title", update);
});
