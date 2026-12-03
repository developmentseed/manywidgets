import { widget } from "@manywidgets/core";
import { marked } from "marked";

export default widget(({ model, el }) => {
  const container = document.createElement("div");
  container.className = "manywidgets-text";
  el.appendChild(container);

  function update(): void {
    const value = model.get("value") ?? "";
    if (model.get("markdown")) {
      container.classList.add("manywidgets-text--markdown");
      // Notebook-authored content rendered in the author's own page.
      container.innerHTML = marked.parse(String(value), { async: false }) as string;
    } else {
      container.classList.remove("manywidgets-text--markdown");
      container.textContent = String(value);
    }
  }

  update();
  model.on("value markdown", update);
});
