import { hook, widget } from "@manywidgets/core";

/** Hook `format(value, { model })`: the text shown for `value`. Default: `String(value)`. */
type FormatHook = (value: unknown, ctx: { model: unknown }) => unknown;

export default widget((ctx) => {
  const { model, el, cleanup } = ctx;
  // Published hook for subclasses (`extend(Stat, { format(value) { … } })`).
  const format = hook<FormatHook>(ctx, "format") ?? ((value: unknown) => String(value));

  const card = document.createElement("div");
  card.className = "manywidgets-stat";

  const labelEl = document.createElement("div");
  labelEl.className = "manywidgets-stat__label";

  const valueRow = document.createElement("div");
  valueRow.className = "manywidgets-stat__value-row";
  const valueEl = document.createElement("span");
  valueEl.className = "manywidgets-stat__value";
  const unitEl = document.createElement("span");
  unitEl.className = "manywidgets-stat__unit";
  valueRow.appendChild(valueEl);
  valueRow.appendChild(unitEl);

  const deltaEl = document.createElement("div");
  deltaEl.className = "manywidgets-stat__delta";

  card.appendChild(labelEl);
  card.appendChild(valueRow);
  card.appendChild(deltaEl);
  el.appendChild(card);

  // Shrink the value's font so a long number fits the card instead of being
  // clipped; the unit wraps below it via CSS.
  function fit(): void {
    valueEl.style.fontSize = "";
    const avail = valueRow.clientWidth;
    const natural = valueEl.getBoundingClientRect().width;
    if (avail > 0 && natural > avail) {
      const base = parseFloat(getComputedStyle(valueEl).fontSize);
      valueEl.style.fontSize = `${Math.floor((base * avail) / natural)}px`;
    }
  }

  function update(): void {
    labelEl.textContent = model.get("label");
    valueEl.textContent = String(format(model.get("value"), { model }));
    unitEl.textContent = model.get("unit");

    fit();

    const delta = model.get("delta");
    if (delta == null || delta === "") {
      deltaEl.textContent = "";
      deltaEl.className = "manywidgets-stat__delta";
      return;
    }
    const n = Number(delta);
    const sign = n > 0 ? "▲" : n < 0 ? "▼" : "•";
    const dir = n > 0 ? "up" : n < 0 ? "down" : "flat";
    deltaEl.textContent = `${sign} ${Math.abs(n)}`;
    deltaEl.className = `manywidgets-stat__delta manywidgets-stat__delta--${dir}`;
  }

  update();
  model.on("label value unit delta", update);

  const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
  observer?.observe(el);
  document.fonts?.ready.then(fit);

  cleanup(() => observer?.disconnect());
});
