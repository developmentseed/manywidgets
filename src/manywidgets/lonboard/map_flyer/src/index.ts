import { type WidgetHandle, asNumber, flyTo, widget } from "@manywidgets/core";

interface Location {
  label?: string;
  longitude: number;
  latitude: number;
  zoom: number;
  [key: string]: unknown;
}

export default widget(async ({ model, el }) => {
  const container = document.createElement("div");
  container.className = "manywidgets-mapflyer";
  const heading = document.createElement("div");
  heading.className = "manywidgets-mapflyer__label";
  const buttons = document.createElement("div");
  buttons.className = "manywidgets-mapflyer__buttons";
  container.append(heading, buttons);
  el.appendChild(container);

  let map: WidgetHandle | null = null;

  function renderButtons(): void {
    buttons.replaceChildren();
    const locations = model.get("locations");
    (Array.isArray(locations) ? (locations as Location[]) : []).forEach((loc, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "manywidgets-mapflyer__button";
      btn.textContent = loc.label || `Location ${i + 1}`;
      btn.addEventListener("click", () => {
        // Every camera key on the preset is forwarded to lonboard's fly-to.
        const { label: _label, ...camera } = loc;
        if (map) flyTo(map, { ...camera, duration: asNumber(model.get("duration"), 4000) });
      });
      buttons.appendChild(btn);
    });
  }

  function renderLabel(): void {
    const text = String(model.get("label") ?? "");
    heading.textContent = text;
    heading.style.display = text ? "" : "none";
  }

  renderLabel();
  renderButtons();
  model.on("label", renderLabel);
  model.on("locations", renderButtons);

  map = await model.widget("map");
});
