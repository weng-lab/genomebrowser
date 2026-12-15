// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { caveModule } from "@weng-lab/genomebrowser-tracks/cave";
import { mountTrack } from "../mountTrack";
import { hoverLine, hoverSignal } from "./signalHover";

const region = { chromosome: "chr1", start: 0, end: 100 };

describe("signal renderer no-data hover", () => {
  it("leaves the last BigWig value once on entering a gap, even across repeated moves", async () => {
    const onHover = vi.fn<(item: unknown) => void>();
    const onLeave = vi.fn<(item: unknown) => void>();
    const view = await mountTrack({
      module: bigWigModule,
      track: { base: { id: "signal", title: "Signal" }, config: { url: "YOUR_URL_HERE" } },
      interaction: { onHover, onLeave },
      data: [{ ...region, end: 25, kind: "value", value: 0 }],
      region,
      width: 4,
    });
    expect(await hoverSignal(view, 0, 4)).toBe("Signal0.00");
    await hoverSignal(view, 0.5, 4);
    expect(onHover).toHaveBeenCalledExactlyOnceWith(
      { x: 0, min: 0, max: 0 },
      expect.objectContaining({ type: "bigwig" }),
    );
    expect(await hoverSignal(view, 1, 4)).toBe("SignalNo data");
    await hoverSignal(view, 2, 4);
    await view.leave(view.content.querySelector('rect[pointer-events="all"]')!);
    expect(hoverLine(view)).toBeUndefined();
    expect(view.tooltip).toBeNull();
    expect(onLeave).toHaveBeenCalledExactlyOnceWith(
      { x: 0, min: 0, max: 0 },
      expect.objectContaining({ type: "bigwig" }),
    );
  });

  it("shows empty CAVE channels in tooltips but sends only populated channels to the host", async () => {
    const onHover = vi.fn<(item: unknown) => void>();
    const onLeave = vi.fn<(item: unknown) => void>();
    const view = await mountTrack({
      module: caveModule,
      track: {
        base: { id: "cave", title: "CAVE" },
        config: { neurotransmitter: "GABA", age: "Adulthood" },
      },
      interaction: { onHover, onLeave },
      data: { top: [{ ...region, end: 25, kind: "value", value: 0.5 }], bottom: [] },
      region,
      width: 4,
    });
    expect(await hoverSignal(view, 0, 4)).toBe("hmC0.50OXBSNo data");
    expect(view.tooltipItem).toMatchObject({ bottom: { x: 0, min: null, max: null } });
    await hoverSignal(view, 1, 4);
    for (const callback of [onHover, onLeave]) {
      expect(callback).toHaveBeenCalledExactlyOnceWith(
        { x: 0, top: { x: 0, min: 0.5, max: 0.5 }, bottom: undefined },
        expect.objectContaining({ type: "cave" }),
      );
    }
  });

  it("shows a BigWig tooltip for an actual empty rendered pixel without firing data callbacks", async () => {
    const onHover = vi.fn<(item: unknown) => void>();
    const view = await mountTrack({
      module: bigWigModule,
      track: {
        base: { id: "signal", title: "Signal", color: "#2266aa", height: 40 },
        config: { url: "YOUR_URL_HERE" },
      },
      interaction: { onHover },
      data: [],
      region,
      width: 4,
    });

    expect(await hoverSignal(view, 1, 4)).toBe("SignalNo data");
    expect(view.tooltipItem).toEqual({ x: 1, min: null, max: null });
    expect(hoverLine(view)).toBe("1");
    expect(onHover).not.toHaveBeenCalled();

    await view.update({ config: { fillWithZero: true } });
    expect(await hoverSignal(view, 1, 4)).toBe("Signal0.00");
  });

  it("shows a CAVE tooltip with both actual empty channel pixels without firing data callbacks", async () => {
    const onHover = vi.fn<(item: unknown) => void>();
    const view = await mountTrack({
      module: caveModule,
      track: {
        base: { id: "cave", title: "CAVE", color: "#2266aa", height: 40 },
        config: {
          neurotransmitter: "GABA",
          age: "Adulthood",
          topColor: "#2266aa",
          bottomColor: "#aa6622",
        },
      },
      interaction: { onHover },
      data: { top: [], bottom: [] },
      region,
      width: 4,
    });

    expect(await hoverSignal(view, 1, 4)).toBe("hmCNo dataOXBSNo data");
    expect(view.tooltipItem).toEqual({
      x: 1,
      top: { x: 1, min: null, max: null },
      bottom: { x: 1, min: null, max: null },
    });
    expect(hoverLine(view)).toBe("1");
    expect(onHover).not.toHaveBeenCalled();
  });
});
