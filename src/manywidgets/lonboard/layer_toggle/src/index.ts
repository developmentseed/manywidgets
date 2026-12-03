import { widget } from "@manywidgets/core";

export default widget({
  // The link to the layer lives here, so it works whether or not the switch
  // is displayed.
  async initialize({ model }) {
    const layer = await model.widget("layer");
    if (!layer) return;
    const apply = (): void => layer.set("visible", !!model.get("value"));
    model.on("value", apply);
    apply();
  },

  render({ model, el }) {
    const container = document.createElement("label");
    container.className = "manywidgets-layertoggle";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "manywidgets-layertoggle__input";
    input.checked = !!model.get("value");

    const track = document.createElement("span");
    track.className = "manywidgets-layertoggle__track";

    const label = document.createElement("span");
    label.className = "manywidgets-layertoggle__label";
    label.textContent = model.get("label");

    container.append(input, track, label);
    el.appendChild(container);

    input.addEventListener("change", () => model.set("value", input.checked));
    model.on("value", (value: unknown) => {
      input.checked = !!value;
    });
    model.on("label", (text: string) => {
      label.textContent = text;
    });
  },
});
