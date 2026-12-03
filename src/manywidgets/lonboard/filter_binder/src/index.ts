import { type RenderContext, type WidgetHandle, asNumber, setByPath, widget } from "@manywidgets/core";

type Model = RenderContext["model"];

const fields = (model: Model) => ({
  low: String(model.get("low_field") || "low"),
  high: String(model.get("high_field") || "high"),
  filter: String(model.get("filter_field") || "filter_range"),
});

const range = (source: WidgetHandle, model: Model): [number, number] => {
  const { low, high } = fields(model);
  return [asNumber(source.get(low)), asNumber(source.get(high))];
};

export default widget({
  // The binding lives here, so it works whether or not the widget is displayed.
  async initialize({ model }) {
    const source = await model.widget("source");
    const layers: WidgetHandle[] = (await model.widgets("layer")).filter(Boolean);
    if (!source) return;
    const { low, high, filter } = fields(model);
    const apply = (): void => {
      for (const layer of layers) {
        setByPath(layer.model, filter, range(source, model));
        layer.model.save_changes?.();
      }
    };
    source.on(`${low} ${high}`, apply);
    apply();
  },

  // Optional: a one-line status, shown when the widget is displayed.
  async render({ model, el }) {
    const status = document.createElement("div");
    status.className = "manywidgets-filterbinder mw-status";
    el.appendChild(status);
    const show = (): void => {
      status.style.display = model.get("show_status") === false ? "none" : "";
    };
    show();
    model.on("show_status", show);

    const { low, high, filter } = fields(model);
    const label = String(model.get("label") || `${low}/${high} → ${filter}`);
    status.textContent = `filter: connecting… ${label}`;
    const source = await model.widget("source");
    if (!source) throw new Error("FilterBinder has no source");
    const draw = (): void => {
      status.dataset.state = "ok";
      status.textContent = `filter: ${label} [${range(source, model).join(", ")}]`;
    };
    source.on(`${low} ${high}`, draw);
    draw();
  },
});
