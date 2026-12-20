import type { AnyTrackModule, TrackViewport } from "../../modules/types";

/**
 * The only translation from the original fetch/render contract to v2.
 * A legacy fetch can depend on arbitrary resources, width, display, or the
 * visible span. Never subdivide it, assume it is serializable, or send it to
 * a worker. Its SVG can be transformed but only where it actually has data.
 */
export function adaptSvgTrack(module: AnyTrackModule): TrackViewport<unknown, unknown> {
  return {
    // A ruler's tick text would otherwise stretch with the genomic axis. Its
    // sequence and feature events still belong to the original renderer.
    paintPreview: module.isRuler ? paintRuler : undefined,
    fetch: module.fetch as TrackViewport<unknown, unknown>["fetch"],
    render: module.render as TrackViewport<unknown, unknown>["render"],
  };
}

let tickFormatter: Intl.NumberFormat | undefined;

const paintRuler: NonNullable<TrackViewport<unknown, unknown>["paintPreview"]> = (
  group,
  { visibleRegion: view, width, color },
) => {
  const format = (tickFormatter ??= new Intl.NumberFormat("en-US"));
  const span = view.end - view.start;
  const target = span / Math.max(1, width / 110);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = Math.max(
    1,
    ([1, 2, 5, 10].find((factor) => factor * magnitude >= target) ?? 10) * magnitude,
  );
  const first = Math.ceil((view.start + 0.5) / step) * step;
  const document = group.ownerDocument;
  const ns = "http://www.w3.org/2000/svg";
  const axis = group.firstElementChild ?? group.appendChild(document.createElementNS(ns, "path"));
  axis.setAttribute("fill", "none");
  axis.setAttribute("stroke", color);
  let marks = `M0 20H${width}`;
  let index = 1;
  for (let value = first; value <= view.end; value += step) {
    const x = ((value - 0.5 - view.start) * width) / span;
    marks += `M${x} 14V20`;
    if (x < 30 || x > width - 30) continue;
    let text = group.children[index++];
    if (!text) {
      text = group.appendChild(document.createElementNS(ns, "text"));
      text.setAttribute("font-size", "11");
      text.setAttribute("fill", color);
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("y", "9");
    }
    text.setAttribute("x", String(x));
    const label = format.format(value);
    if (text.textContent !== label) text.textContent = label;
  }
  while (group.children.length > index) group.lastElementChild?.remove();
  axis.setAttribute("d", marks);
  return true;
};
