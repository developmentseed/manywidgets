import { describe, expect, it } from "vitest";
import { fakeHost, fakeModel, mountEl } from "@manywidgets/test-utils";
import widget from "../src/index";

describe("GridItem", () => {
  it("mounts its child with no extra wrapper markup", async () => {
    const host = fakeHost();
    const el = mountEl();
    const model = fakeModel({ child: "IPY_MODEL_c", col_span: 2, row_span: 2, area: "" });
    await widget.render({ model, el, host } as never);

    expect(el.classList.contains("manywidgets-grid-item")).toBe(true);
    expect(host.mounted).toEqual(["IPY_MODEL_c"]);
    expect(el.querySelector("[data-child]")!.getAttribute("data-child")).toBe("IPY_MODEL_c");
  });

  it("no-ops when there is no child", async () => {
    const host = fakeHost();
    const el = mountEl();
    const model = fakeModel({ child: null, col_span: 1, row_span: 1, area: "" });
    await widget.render({ model, el, host } as never);

    expect(host.mounted).toEqual([]);
  });

  it("applies theme=/style= (theme_vars) to its element so children inherit it", async () => {
    const host = fakeHost();
    const el = mountEl();
    const model = fakeModel({ child: "IPY_MODEL_c", col_span: 1, row_span: 1, area: "", theme_vars: { "--mw-color-accent": "green" } });
    const dispose = await widget.render({ model, el, host } as never);
    expect(el.classList.contains("manywidgets-theme")).toBe(true);
    expect(el.style.getPropertyValue("--mw-color-accent")).toBe("green");
    model.set("theme_vars", { "--mw-color-accent": "blue" });
    expect(el.style.getPropertyValue("--mw-color-accent")).toBe("blue");
    dispose();
    model.set("theme_vars", { "--mw-color-accent": "red" });
    expect(el.style.getPropertyValue("--mw-color-accent")).toBe("blue");
  });
});
