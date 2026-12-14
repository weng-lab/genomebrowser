// @vitest-environment jsdom

import { defineTrackModule, type TrackRendererProps } from "@weng-lab/genomebrowser";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { useFeatureEvents } from "../../src/shared/featureEvents";
import { mountTrack } from "../mountTrack";

type Item = { id: string; label: string; focusable: boolean };
type Config = { withDetails: boolean };

const region = { chromosome: "chr1", start: 0, end: 100 };

function createFeatureModule(openDetails: (item: Item) => void) {
  function Renderer({ config, data }: TrackRendererProps<Config, Item[]>) {
    const events = useFeatureEvents<Item, Config>(config.withDetails ? openDetails : undefined);
    return (
      <g>
        {data.map((item, index) => (
          <rect
            key={item.id}
            data-feature={item.id}
            x={index * 20}
            y={0}
            width={15}
            height={12}
            {...events(item, item.label, item.focusable)}
          />
        ))}
      </g>
    );
  }

  return defineTrackModule<Item>()({
    type: "feature-events-probe",
    configSchema: z.object({ withDetails: z.boolean().default(true) }),
    fetch: async () => [] as Item[],
    render: { full: Renderer },
    tooltipComponent: ({ item }) => <text>{item.label}</text>,
  });
}

describe("useFeatureEvents", () => {
  it("wires hover tooltips, click, and Enter/Space activation to openDetails when no host onClick is supplied", async () => {
    const openDetails = vi.fn<(item: Item) => void>();
    const onHover = vi.fn<(item: Item) => void>();
    const onLeave = vi.fn<(item: Item) => void>();
    const module = createFeatureModule(openDetails);
    const items: Item[] = [
      { id: "visible", label: "Visible feature", focusable: true },
      { id: "overscan", label: "Overscan feature", focusable: false },
    ];
    const view = await mountTrack({
      module,
      track: { base: { id: "probe", title: "Probe" }, config: { withDetails: true } },
      interaction: { onHover, onLeave },
      data: items,
      region,
      width: 100,
    });

    const visible = view.content.querySelector('[data-feature="visible"]')!;
    const overscan = view.content.querySelector('[data-feature="overscan"]')!;

    expect(visible.getAttribute("role")).toBe("button");
    expect(visible.getAttribute("tabindex")).toBe("0");
    expect(visible.getAttribute("aria-label")).toBe("Visible feature");
    expect((visible as SVGElement).style.cursor).toBe("pointer");

    expect(overscan.getAttribute("role")).toBeNull();
    expect(overscan.getAttribute("tabindex")).toBeNull();
    expect(overscan.getAttribute("aria-label")).toBeNull();

    expect(await view.hover(visible)).toContain("Visible feature");
    expect(onHover).toHaveBeenCalledWith(
      items[0],
      expect.objectContaining({ type: "feature-events-probe" }),
    );

    await view.settle(() =>
      visible.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
    );
    expect(openDetails).not.toHaveBeenCalled();

    await view.settle(() =>
      visible.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
    );
    expect(openDetails).toHaveBeenCalledTimes(1);
    expect(openDetails).toHaveBeenLastCalledWith(items[0]);
    expect(view.tooltip).toBeNull();

    expect(await view.hover(visible)).toContain("Visible feature");
    await view.settle(() =>
      visible.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true })),
    );
    expect(openDetails).toHaveBeenCalledTimes(2);
    expect(view.tooltip).toBeNull();

    await view.click(visible);
    expect(openDetails).toHaveBeenCalledTimes(3);

    await view.leave(visible);
    expect(onLeave).toHaveBeenCalledWith(
      items[0],
      expect.objectContaining({ type: "feature-events-probe" }),
    );
  });

  it("prefers host interaction.onClick over openDetails and omits button semantics when non-interactive", async () => {
    const openDetails = vi.fn<(item: Item) => void>();
    const onClick = vi.fn<(item: Item) => void>();
    const module = createFeatureModule(openDetails);
    const items: Item[] = [{ id: "only", label: "Gene A", focusable: true }];

    const hoverOnly = await mountTrack({
      module,
      track: { base: { id: "hover-only", title: "Hover only" }, config: { withDetails: false } },
      data: items,
      region,
      width: 100,
    });
    const hoverTarget = hoverOnly.content.querySelector('[data-feature="only"]')!;
    expect(hoverTarget.getAttribute("role")).toBeNull();
    expect(hoverTarget.getAttribute("tabindex")).toBeNull();
    expect((hoverTarget as SVGElement).style.cursor).toBe("default");
    expect(await hoverOnly.hover(hoverTarget)).toContain("Gene A");

    const hostClickable = await mountTrack({
      module,
      track: {
        base: { id: "clickable", title: "Clickable" },
        config: { withDetails: false },
      },
      interaction: { onClick },
      data: items,
      region,
      width: 100,
    });
    const clickTarget = hostClickable.content.querySelector('[data-feature="only"]')!;
    expect(clickTarget.getAttribute("role")).toBe("button");
    expect(clickTarget.getAttribute("tabindex")).toBe("0");
    expect(clickTarget.getAttribute("aria-label")).toBe("Gene A");
    expect((clickTarget as SVGElement).style.cursor).toBe("pointer");

    await hostClickable.settle(() =>
      clickTarget.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
    );
    expect(onClick).toHaveBeenCalledWith(
      items[0],
      expect.objectContaining({ type: "feature-events-probe" }),
    );
    expect(openDetails).not.toHaveBeenCalled();
  });
});
