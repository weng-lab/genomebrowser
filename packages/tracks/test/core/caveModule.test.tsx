// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { caveModule } from "@weng-lab/genomebrowser-tracks/cave";
import { choose, enter, field, selectField } from "../settings/fields";
import { mountTrack } from "../mountTrack";

const base = { id: "cave", title: "CAVE", color: "#123456", height: 35 };
const config = { neurotransmitter: "GABA", age: "Adulthood" } as const;

describe("CAVE module", () => {
  it("keeps the chosen dataset and draws each channel in its edited color at full opacity", async () => {
    const region = { chromosome: "chr1", start: 0, end: 1 };
    const values = [{ kind: "value" as const, ...region, value: 0.5 }];
    const view = await mountTrack({
      module: caveModule,
      track: { base, config: { ...config, bottomColor: "#654321" } },
      data: { top: values, bottom: values },
      region,
      width: 1,
    });
    const colors = () =>
      Array.from(view.content.querySelectorAll("path"), (path) => path.getAttribute("fill"));
    expect(colors()).toEqual(["#000000", "#654321"]);
    const dialog = await view.openSettings();
    expect(selectField(dialog, "Age")?.textContent).toBe("Adulthood");
    await choose(dialog, "Neurotransmitter", "GLU");
    await choose(dialog, "Age", "Late childhood");
    await enter(field(dialog, "Top color"), "#112233");
    expect(colors()).toEqual(["#112233", "#654321"]);
    await enter(field(dialog, "Bottom color"), "#445566");

    expect(view.trackStore.getState().getTrack("cave")?.config).toMatchObject({
      neurotransmitter: "GLU",
      age: "Late_Childhood",
    });
    expect(colors()).toEqual(["#112233", "#445566"]);
    expect(view.content.querySelector('path[fill-opacity]:not([fill-opacity="1"])')).toBeNull();
  });

  it("rejects non-hexadecimal signal colors", () => {
    for (const colors of [{ topColor: "rebeccapurple" }, { bottomColor: "#abc" }]) {
      expect(() => caveModule.create({ base, config: { ...config, ...colors } })).toThrow(
        /six-digit hexadecimal color/,
      );
    }
  });
});
