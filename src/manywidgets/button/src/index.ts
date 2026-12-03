import { asNumber, widget } from "@manywidgets/core";

export default widget(({ model, el }) => {
  const button = document.createElement("button");
  button.className = "manywidgets-button";
  button.type = "button";
  button.textContent = model.get("label");

  el.appendChild(button);

  button.addEventListener("click", () => {
    model.set("clicks", asNumber(model.get("clicks")) + 1);
  });

  model.on("label", () => {
    button.textContent = model.get("label");
  });
});
