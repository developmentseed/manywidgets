import { widget } from "@manywidgets/core";

export default widget(({ model, el }) => {
  const container = document.createElement("label");
  container.className = "manywidgets-toggle";

  const input = document.createElement("input");
  input.type = "checkbox";
  input.className = "manywidgets-toggle__input";
  input.checked = !!model.get("value");

  const track = document.createElement("span");
  track.className = "manywidgets-toggle__track";

  const label = document.createElement("span");
  label.className = "manywidgets-toggle__label";
  label.textContent = model.get("label");

  container.appendChild(input);
  container.appendChild(track);
  container.appendChild(label);
  el.appendChild(container);

  input.addEventListener("change", () => {
    model.set("value", input.checked);
  });

  model.on("value", () => {
    input.checked = !!model.get("value");
  });
  model.on("label", () => {
    label.textContent = model.get("label");
  });
});
