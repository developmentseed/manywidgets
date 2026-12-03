import { widget } from "@manywidgets/core";

type Category = string | number | [unknown, string];

const catValue = (c: Category): unknown => (Array.isArray(c) ? c[0] : c);
const catLabel = (c: Category): string => (Array.isArray(c) ? String(c[1]) : String(c));
const key = (v: unknown): string => JSON.stringify(v);

export default widget({
  // The link to the layer lives here, so it works whether or not the
  // checkboxes are displayed.
  async initialize({ model }) {
    const layer = await model.widget("layer");
    if (!layer) return;
    const apply = (): void => layer.set("filter_categories", model.get("value") || []);
    model.on("value", apply);
    apply();
  },

  render({ model, el }) {
    const container = document.createElement("div");
    container.className = "manywidgets-layerfilter";

    const heading = document.createElement("div");
    heading.className = "manywidgets-layerfilter__label";
    heading.textContent = model.get("label");

    const list = document.createElement("ul");
    list.className = "manywidgets-layerfilter__list";
    container.append(heading, list);
    el.appendChild(container);

    let boxes: Array<{ value: unknown; input: HTMLInputElement }> = [];

    function syncChecked(): void {
      const enabled = new Set(((model.get("value") || []) as unknown[]).map(key));
      for (const box of boxes) box.input.checked = enabled.has(key(box.value));
    }

    function build(): void {
      list.replaceChildren();
      boxes = [];
      for (const c of (model.get("categories") || []) as Category[]) {
        const li = document.createElement("li");
        li.className = "manywidgets-layerfilter__item";
        const lbl = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        const span = document.createElement("span");
        span.textContent = catLabel(c);
        lbl.append(input, span);
        li.appendChild(lbl);
        list.appendChild(li);
        boxes.push({ value: catValue(c), input });
        input.addEventListener("change", () => {
          model.set("value", boxes.filter((b) => b.input.checked).map((b) => b.value));
        });
      }
      syncChecked();
    }

    build();
    model.on("categories", build);
    model.on("value", syncChecked);
    model.on("label", (text: string) => {
      heading.textContent = text;
    });
  },
});
