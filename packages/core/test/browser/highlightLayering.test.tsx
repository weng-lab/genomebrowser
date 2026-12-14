// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { z } from "zod";
import { GenomeBrowser } from "../../src/browser/GenomeBrowser";
import { createBrowserStore } from "../../src/browser/state/browserStore";
import { createTrackStore } from "../../src/browser/state/trackStore";
import type { TrackRendererProps } from "../../src/modules/types";
import { defineTrackModule } from "../../src/modules/defineTrackModule";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

it("layers visible fills behind marks and clipped outlines above them", async () => {
  const module = defineTrackModule({
    type: "colored-marks",
    configSchema: z.object({}),
    fetch: async () => null,
    render: {
      full: ({ region, width }: TrackRendererProps<Record<string, never>, null>) => (
        <rect
          data-testid="mark"
          x={((125 - region.start) / (region.end - region.start)) * width}
          width={20}
          height={20}
          fill="#008000"
        />
      ),
    },
  });
  const browserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 1000, chr2: 1000 } },
    region: { chromosome: "chr1", start: 100, end: 200 },
    marginWidth: 100,
    trackWidth: 500,
    highlights: [
      {
        id: "opaque",
        region: { chromosome: "chr1", start: 120, end: 180 },
        color: "#ffff00",
        opacity: 1,
      },
      { id: "outline", region: { start: 90, end: 150 }, color: "#ff00ff", type: "outlined" },
      { id: "hidden", region: { start: 120, end: 180 }, color: "#112233", hidden: true },
      { id: "other", region: { chromosome: "chr2", start: 120, end: 180 }, color: "#223344" },
      { id: "clear", region: { start: 120, end: 140 }, color: "#445566", opacity: 0 },
      { id: "implicit", region: { start: 150, end: 175 }, color: "#334455" },
    ],
  });
  const trackStore = createTrackStore({
    modules: [module],
    tracks: [module.create({ base: { id: "marks", title: "Marks" }, config: {} })],
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(
        <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
      );
    });
    const highlight = container.querySelector('rect[fill="#ffff00"]')!;
    const mark = container.querySelector('[data-testid="mark"]')!;
    const excluded = container.querySelectorAll('rect[fill="#112233"], rect[fill="#223344"]');
    expect(Array.from(excluded, (rect) => rect.getAttribute("fill"))).toEqual([]);
    expect(container.querySelector('rect[fill="#445566"]')?.getAttribute("fill-opacity")).toBe("0");
    const implicit = container.querySelector('rect[fill="#334455"]')!;
    expect(implicit.getAttribute("fill-opacity")).toBe("0.2");
    expect(implicit.getAttribute("width")).toBe("125");
    expect(highlight.getAttribute("fill-opacity")).toBe("1");
    expect(highlight.compareDocumentPosition(mark) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(highlight.closest('[pointer-events="none"]')).not.toBeNull();
    const outline = container.querySelector('rect[stroke="#ff00ff"]')!;
    expect(mark.compareDocumentPosition(outline) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(outline.getAttribute("fill")).toBe("none");
    expect(outline.getAttribute("stroke-opacity")).toBe("1");
    expect(outline.closest("[clip-path]")).not.toBeNull();
    // Clip the outline at the viewport, without inventing an edge at the first visible base.
    expect(outline.getAttribute("width")).toBe("300");
    expect(Number(highlight.getAttribute("x")) - Number(outline.getAttribute("x"))).toBe(150);
    expect(container.querySelectorAll('rect[stroke="#ff00ff"]')).toHaveLength(1);
    expect(container.querySelectorAll('rect[fill="#ffff00"]')).toHaveLength(1);
    const title = Array.from(container.querySelectorAll("text")).find((text) =>
      text.textContent?.startsWith("Marks"),
    )!;
    expect(
      title
        .closest('g[transform^="translate(0,"]')
        ?.querySelector('rect[x="100"][y="0"]')
        ?.getAttribute("fill"),
    ).toBe("transparent");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
