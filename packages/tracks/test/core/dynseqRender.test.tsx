// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { dynseqModule } from "@weng-lab/genomebrowser-tracks/dynseq";
import { mountTrack } from "../mountTrack";

it("makes only visible sequence letters keyboard targets when a host enables clicks", async () => {
  const region = { chromosome: "chr1", start: 10, end: 12 };
  const interaction = {
    onClick: vi.fn<(item: unknown) => void>(),
    onHover: vi.fn<(item: unknown) => void>(),
    onLeave: vi.fn<(item: unknown) => void>(),
  };
  const view = await mountTrack({
    module: dynseqModule,
    track: {
      base: { id: "scores", title: "Scores" },
      config: { url: "YOUR_URL_HERE", twoBitUrl: "YOUR_URL_HERE" },
    },
    region,
    visibleRegion: { ...region, end: 11 },
    data: {
      signal: [{ ...region, kind: "value", value: -1 }],
      sequence: [{ ...region, sequence: "at" }],
    },
    interaction: { onHover: interaction.onHover, onLeave: interaction.onLeave },
  });
  const letters = () => view.content.querySelectorAll<SVGRectElement>('rect[fill="transparent"]');
  expect(letters()[0].style.cursor).toBe("default");
  expect(view.content.querySelector("[tabindex]")).toBeNull();
  expect(await view.hover(letters()[0])).toBe("APosition11Score-1.0000");
  expect(await view.leave(letters()[0])).toBe("");

  await view.update({ interaction });
  const [visible, overscan] = letters();
  expect(visible.getAttribute("aria-label")).toBe("A at chr1:11");
  expect(visible.getAttribute("tabindex")).toBe("0");
  expect(overscan.hasAttribute("role")).toBe(false);
  expect(overscan.hasAttribute("tabindex")).toBe(false);
  await view.settle(() =>
    visible.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  for (const callback of Object.values(interaction)) {
    expect(callback).toHaveBeenCalledExactlyOnceWith(
      { base: "A", position: 10, score: -1 },
      expect.objectContaining({ type: "dynseq" }),
    );
  }
});
