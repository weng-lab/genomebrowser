// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { bigBedModule, type BigBedRow } from "@weng-lab/genomebrowser-tracks/bigbed";
import { mountTrack } from "../mountTrack";

const config = { url: "YOUR_URL_HERE", rowHeight: 7 };
const data: BigBedRow[] = [
  { chromosome: "chr1", start: 0, end: 20, fields: [] },
  { chromosome: "chr1", start: 10, end: 30, fields: [] },
];
const region = { chromosome: "chr1", start: 0, end: 100 };

async function mount(display: "dense" | "squish", rows = data, visibleRegion = region) {
  return mountTrack({
    module: bigBedModule,
    track: { base: { id: "peaks", title: "Peaks", height: 99, display }, config },
    data: rows,
    region,
    visibleRegion,
    width: 100,
  });
}

describe("BigBed row layout", () => {
  it.each(["dense", "squish"] as const)(
    "updates %s activation and the accessible interval when a host adds a click handler",
    async (display) => {
      const view = await mount(display);
      const interval = () => view.content.querySelector<SVGRectElement>("rect[x]")!;
      const end = display === "dense" ? 30 : 20;
      expect(interval().style.cursor).not.toBe("pointer");
      expect(interval().hasAttribute("role")).toBe(false);
      expect(interval().hasAttribute("tabindex")).toBe(false);
      expect(await view.hover(interval())).toBe(`Locationchr1:1–${end}`);
      expect(await view.leave(interval())).toBe("");

      const interaction = {
        onClick: vi.fn<(item: unknown) => void>(),
        onHover: vi.fn<(item: unknown) => void>(),
        onLeave: vi.fn<(item: unknown) => void>(),
      };
      await view.update({ interaction });
      const feature = interval();
      expect(feature.style.cursor).toBe("pointer");
      expect(feature.getAttribute("role")).toBe("button");
      expect(feature.getAttribute("tabindex")).toBe("0");
      expect(feature.getAttribute("aria-label")).toBe(`chr1:1–${end}`);
      await view.hover(feature);
      expect(await view.click(feature)).toBe("");
      await view.leave(feature);
      for (const callback of Object.values(interaction)) {
        expect(callback).toHaveBeenCalledExactlyOnceWith(
          { ...data[0], end },
          expect.objectContaining({ type: "bigbed" }),
        );
      }

      await view.setView({ visibleRegion: { ...region, start: 35 } });
      expect(view.content.querySelector("[tabindex]")).toBeNull();
      expect(view.content.querySelector('[role="button"]')).toBeNull();
    },
  );

  it("shows a selected feature's fields in the host's container, unless the host handles clicks", async () => {
    const details = document.createElement("div");
    document.body.append(details);
    onTestFinished(() => details.remove());
    const onOpen = vi.fn();
    const view = await mountTrack({
      module: bigBedModule,
      track: { base: { id: "peaks", title: "Peaks", display: "dense" }, config },
      data: [{ ...data[0], name: "peak 1", score: 5 }],
      region,
      width: 100,
      featureDetails: { onOpen, containers: new Map([["peaks", details]]) },
    });
    const feature = view.content.querySelector<SVGRectElement>("rect[x]")!;
    expect(feature.style.cursor).toBe("pointer");
    expect(feature.getAttribute("role")).toBe("button");

    await view.click(feature);
    expect(onOpen).toHaveBeenCalledExactlyOnceWith("peaks");
    expect(details.querySelector("h2")?.textContent).toBe("peak 1");
    const fields = [...details.querySelectorAll("dt")].map((term) => [
      term.textContent,
      term.nextElementSibling?.textContent,
    ]);
    expect(fields).toEqual([
      ["Location", "chr1:1–20"],
      ["Score", "5"],
    ]);

    const onClick = vi.fn();
    await view.update({ interaction: { onClick } });
    await view.click(view.content.querySelector("rect[x]")!);
    expect(onClick).toHaveBeenCalledOnce();
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("uses one configured row for dense and packed row count for squish", async () => {
    const dense = await mount("dense");
    const squish = await mount("squish");

    expect(dense.height).toBe(7);
    expect(squish.height).toBe(14);
    expect(dense.content.innerHTML).toContain('height="7"');
    expect(dense.content.innerHTML).toContain('height="4.2"');
    expect(squish.content.innerHTML).toContain('height="14"');
    expect(squish.content.innerHTML).toContain('transform="translate(0,7)"');
  });

  it("keeps zero-length BED rows at the viewport edges out of the visible height", async () => {
    const view = await mount(
      "squish",
      [
        { ...data[0], start: 30, end: 60 },
        { ...data[0], start: 30, end: 30 },
        { ...data[0], start: 60, end: 60 },
        { ...data[0], chromosome: "chr2", start: 35, end: 55 },
      ],
      { ...region, start: 30, end: 60 },
    );
    expect(view.content.querySelectorAll("rect[x]")).toHaveLength(4);
    expect(view.height).toBe(7);

    await view.setView({ visibleRegion: { ...region, start: 20, end: 70 } });
    expect(view.height).toBe(14);
  });

  it("counts only visible squish rows while rendering overscan rows", async () => {
    const view = await mount(
      "squish",
      [
        { chromosome: "chr1", start: 10, end: 30, fields: [] },
        { chromosome: "chr1", start: 10, end: 30, fields: [] },
        { chromosome: "chr1", start: 70, end: 80, fields: [] },
      ],
      { chromosome: "chr1", start: 60, end: 90 },
    );

    expect(view.height).toBe(7);
    expect(view.content.innerHTML).toContain('transform="translate(0,7)"');
  });
});
