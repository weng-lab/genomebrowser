import type { GenomicRegion, TrackRendererProps } from "@weng-lab/genomebrowser";
import { lighten } from "../../shared/signal";
import type { BigWigConfig } from "../schema";
import { addToWindow, columns } from "./columns";
import { densePaths, fullPaths } from "./paths";
import type { SignalWindow } from "./protocol";

type Segment = [start: number, end: number];
const resolution = ({ region, high }: SignalWindow) => (region.end - region.start) / high.length;

// Split only at cache boundaries. A detailed window wins over a coarse parent,
// without merging a peak from the parent into its higher-resolution child.
function compose(view: GenomicRegion, width: number, sources: SignalWindow[]) {
  const output = columns(view, width);
  let gaps: Segment[] = [[view.start, view.end]];
  for (const source of sources.sort((a, b) => resolution(a) - resolution(b))) {
    const { region, low, high } = source;
    const next: Segment[] = [];
    for (const [left, right] of gaps) {
      const a = Math.max(left, region.start),
        b = Math.min(right, region.end);
      if (a >= b) {
        next.push([left, right]);
        continue;
      }
      if (left < a) next.push([left, a]);
      if (b < right) next.push([b, right]);
      const step = resolution(source);
      const first = Math.max(0, Math.floor((a - region.start) / step));
      const last = Math.min(high.length, Math.ceil((b - region.start) / step));
      for (let i = first; i < last; i++) {
        if (Number.isNaN(high[i])) continue;
        const x = Math.max(a, region.start + step * i);
        const y = Math.min(b, region.start + step * (i + 1));
        addToWindow(output, x, y, low[i], high[i]);
        output.min = Math.min(output.min, low[i]);
        output.max = Math.max(output.max, high[i]);
      }
    }
    gaps = next;
    if (!gaps.length) break;
  }
  output.gaps = output.high.includes(NaN);
  return { output, gaps };
}

/** An approximate SVG is drawn only when the original no longer covers the
 * view or a deep zoom would magnify it into a huge offscreen path. */
export function paintWindow(
  group: SVGGElement,
  props: TrackRendererProps<BigWigConfig, SignalWindow> & { display: string },
  sources: SignalWindow[],
) {
  const { config, color, display, height, width, visibleRegion: view } = props;
  const n = Math.max(1, Math.min(Math.ceil(width), 1536));
  const { output, gaps } = compose(view, n, sources);
  let index = 0;
  const draw = (d: string, fill: string) => {
    let path = group.children[index++];
    if (!path)
      path = group.appendChild(
        group.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "path"),
      );
    path.setAttribute("transform", `scale(${width / n},1)`);
    path.setAttribute("fill", fill);
    path.setAttribute("d", d);
  };
  if (display === "dense") {
    for (const [fill, d] of densePaths(output, config, height, color)) draw(d, fill);
  } else {
    const paths = fullPaths(output, config, height);
    if (paths.low) draw(paths.low, lighten(color, 0.2));
    draw(paths.high, color);
  }
  // Make unloaded areas distinct from zero signal and real gaps in the file.
  if (gaps.length) {
    let unknown = "";
    const scale = n / (view.end - view.start);
    for (const [a, b] of gaps) {
      const x = (a - view.start) * scale,
        w = (b - a) * scale;
      unknown += `M${x} 0h${w}v${height}h-${w}Z`;
    }
    draw(unknown, "#edf1f3");
  }
  while (group.children.length > index) group.lastElementChild?.remove();
  return true;
}
