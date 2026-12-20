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
function compose(
  view: GenomicRegion,
  width: number,
  sources: SignalWindow[],
  visible: GenomicRegion,
) {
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
        if (x < visible.end && y > visible.start) {
          output.min = Math.min(output.min, low[i]);
          output.max = Math.max(output.max, high[i]);
        }
      }
    }
    gaps = next;
    if (!gaps.length) break;
  }
  const step = resolution(output);
  const first = Math.floor((visible.start - view.start) / step);
  const last = Math.ceil((visible.end - view.start) / step);
  output.gaps = output.high.subarray(first, last).includes(NaN);
  return { output, gaps };
}

type PreviewProps = TrackRendererProps<BigWigConfig, SignalWindow> & { display: string };
type Strip = {
  region: GenomicRegion;
  bins: number;
  span: number;
  incomplete: boolean;
  revision: number;
};

/** Cache the path geometry on the private layer. Motion within that strip
 * is one transform, even when dense signals have many different fills.
 * Detaching the layer releases the paths and their cache together.
 */
export function createWindowPainter() {
  const strips = new WeakMap<Element, Strip>();
  return (
    group: SVGGElement,
    props: PreviewProps,
    limit: number,
    revision: number,
    sources: (region: GenomicRegion) => SignalWindow[],
  ) => {
    const { width, visibleRegion: view } = props;
    const span = view.end - view.start;
    const layer =
      group.firstElementChild ??
      group.appendChild(group.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g"));
    let strip = strips.get(layer);
    if (
      !strip ||
      view.start < strip.region.start ||
      view.end > strip.region.end ||
      span < strip.span * 0.65 ||
      span > strip.span * 1.5 ||
      (strip.incomplete && strip.revision !== revision)
    ) {
      const region = {
        chromosome: view.chromosome,
        start: Math.max(0, view.start - span),
        end: Math.min(limit, view.end + span),
      };
      const bins = Math.max(
        1,
        Math.min(1536, Math.ceil((width * (region.end - region.start)) / span)),
      );
      const { output, gaps } = compose(region, bins, sources(region), view);
      drawPaths(layer, props, output, gaps);
      strip = { region, bins, span, incomplete: gaps.length > 0, revision };
      strips.set(layer, strip);
    }
    const scale = width / span;
    const offset = (strip.region.start - view.start) * scale;
    const stretch = ((strip.region.end - strip.region.start) * scale) / strip.bins;
    layer.setAttribute("transform", `translate(${offset},0) scale(${stretch},1)`);
    return true;
  };
}

function drawPaths(group: Element, props: PreviewProps, output: SignalWindow, gaps: Segment[]) {
  const { config, color, display, height } = props;
  const {
    region: view,
    high: { length: n },
  } = output;
  let index = 0;
  const draw = (d: string, fill: string) => {
    let path = group.children[index++];
    if (!path)
      path = group.appendChild(
        group.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "path"),
      );
    path.setAttribute("fill", fill);
    path.setAttribute("d", d);
  };
  if (display === "dense") {
    for (const [fill, d] of densePaths(output, config, height, color)) draw(d, fill);
  } else {
    const paths = fullPaths(output, config, height, true);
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
}
