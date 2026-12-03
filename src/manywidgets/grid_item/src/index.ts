import { mountChild, widget } from "@manywidgets/core";

export default widget(async ({ model, el, host, cleanup }) => {
  el.classList.add("manywidgets-grid-item");
  const child = model.get("child");
  if (child) cleanup(await mountChild({ model: model.model, host }, child, el));
});
