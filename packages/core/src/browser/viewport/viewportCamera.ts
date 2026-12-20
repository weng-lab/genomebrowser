import type { GenomicRegion } from "../../genome/region";
import type { BrowserStoreInstance } from "../state/browserStore";
import type { ContentPlacement, RegisterContentGroup } from "./useContentTransform";
import { listenToNavigation } from "./viewportInput";

const span = (r: GenomicRegion) => r.end - r.start;
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));

type Geometry = { region: GenomicRegion; width: number; margin: number };

/**
 * Owns the transient view of one SVG. The store remains the source of truth
 * for committed integer regions. A group joining mid-gesture (for instance
 * when a request resolves) gets the same transform before the next paint.
 */
export class ViewportCamera {
  private readonly groups = new Map<SVGGElement, ContentPlacement>();
  private svg?: SVGSVGElement;
  private geometry?: Geometry;
  private shown?: GenomicRegion;
  private target?: GenomicRegion;
  private frame?: number;
  private refresh?: number;
  private timer?: ReturnType<typeof setTimeout>;
  private last = 0;
  private velocity = 0;
  private direct = false;
  private reduced = false;
  private holding = false;
  private interruptInput?: () => void;

  constructor(
    private readonly store: BrowserStoreInstance,
    private readonly dismiss: () => void,
  ) {}

  readonly isMoving = () => this.target !== undefined;

  readonly registerContentGroup: RegisterContentGroup = (node, placement) => {
    this.groups.set(node, placement);
    this.project(node, placement);
    return () => {
      this.groups.delete(node);
      placement.layer?.dispose();
    };
  };

  setGeometry(geometry: Geometry) {
    this.geometry = geometry;
    this.cancel();
  }

  connect(svg: SVGSVGElement) {
    this.svg = svg;
    this.reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const input = listenToNavigation(svg, this);
    this.interruptInput = input.reset;
    const unsubscribe = this.store.subscribe((state, previous) => {
      const viewChanged = state.region !== previous.region || state.assembly !== previous.assembly;
      // Host navigation can retain the same renderer and skip move() entirely.
      // Cancel its queued hover frame as well as any visible tooltip.
      if (viewChanged) this.dismiss();
      if (viewChanged || state.selectionMode !== previous.selectionMode) this.cancel();
    });
    return () => {
      this.cancel();
      unsubscribe();
      input.disconnect();
      this.interruptInput = undefined;
      this.svg = undefined;
    };
  }

  get enabled() {
    return this.store.getState().selectionMode === "pan" && (this.geometry?.width ?? 0) > 0;
  }
  get view() {
    return this.shown ?? this.store.getState().region;
  }
  get destination() {
    return this.target ?? this.view;
  }
  get width() {
    return this.geometry?.width ?? 0;
  }
  fraction(x: number) {
    return clamp((x - (this.geometry?.margin ?? 0)) / this.width, 0, 1);
  }

  /** Keep a pointer's anchor in genomic space, including while pinching. */
  projectView(from: GenomicRegion, factor: number, anchor: number, translate: number) {
    const length = this.store.getState().assembly.chromosomes[from.chromosome];
    const size = clamp(span(from) * factor, 1, length);
    const start = clamp(
      from.start + (span(from) - size) * anchor - (translate * size) / this.width,
      0,
      length - size,
    );
    return { chromosome: from.chromosome, start, end: start + size };
  }

  hold() {
    this.holding = true;
    if (this.target) {
      this.stop();
      this.target = this.view;
    }
  }

  move(next: GenomicRegion, direct: boolean) {
    if (!this.target) {
      this.last = performance.now();
      this.shown = this.view;
      this.dismiss();
      this.svg?.setAttribute("data-viewport-moving", "");
    }
    this.direct = direct;
    this.velocity = 0;
    clearTimeout(this.timer);
    this.target = next;
    this.requestFrame();
  }

  release(velocity: number) {
    this.holding = false;
    if (!this.target) return;
    // Velocity is in logical SVG units per millisecond.
    this.velocity = this.reduced ? 0 : clamp(velocity, -this.width * 0.0015, this.width * 0.0015);
    this.requestFrame();
  }

  private requestFrame() {
    if (this.frame === undefined) this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (time: number) => {
    this.frame = undefined;
    if (!this.target || !this.shown) return;
    const dt = clamp(time - this.last, 4, 40);
    this.last = time;
    if (this.velocity) {
      this.target = this.projectView(this.target, 1, 0, this.velocity * dt);
      this.velocity *= Math.exp(-dt / 58);
      if (Math.abs(this.velocity) < this.width * 0.0001) this.velocity = 0;
    }
    const { target, shown } = this;
    const distance = Math.max(
      Math.abs(shown.start - target.start),
      Math.abs(shown.end - target.end),
    );
    const mix = 1 - Math.exp(-dt / 19);
    this.shown =
      this.direct || this.reduced || distance < span(target) * 0.0006
        ? target
        : {
            chromosome: target.chromosome,
            start: shown.start + (target.start - shown.start) * mix,
            end: shown.end + (target.end - shown.end) * mix,
          };
    this.paint();
    if (this.velocity || this.shown !== target) this.requestFrame();
    else if (!this.holding) this.timer = setTimeout(this.commit, this.direct ? 0 : 65);
  };

  private project(node: SVGGElement, { x, layer, stationary }: ContentPlacement) {
    if (!this.geometry) return;
    const { region, margin } = this.geometry;
    const view = this.shown ?? region;
    const zoom = span(region) / span(view);
    // No clamp to overscan. A slow or narrow row cannot stop the camera.
    const tx = stationary
      ? x
      : margin + (x - margin) * zoom + ((region.start - view.start) * this.width) / span(view);
    const scale = stationary ? 1 : zoom * (layer?.scale ?? 1);
    const transform = `translate(${tx},0)` + (scale === 1 ? "" : ` scale(${scale},1)`);
    if (node.getAttribute("transform") !== transform) node.setAttribute("transform", transform);
    layer?.paint(view, this.width, this.isMoving(), this.requestPaint);
  }
  // An overview may arrive after the last pointer movement, or between a
  // commit and the exact read. Redraw once without stepping or settling the
  // camera. A scheduled motion frame already paints all registered layers.
  private readonly requestPaint = () => {
    if (!this.svg || this.frame !== undefined || this.refresh !== undefined) return;
    this.refresh = requestAnimationFrame(() => {
      this.refresh = undefined;
      if (this.frame === undefined) this.paint();
    });
  };

  private paint() {
    for (const [node, placement] of this.groups) this.project(node, placement);
  }
  private stop() {
    clearTimeout(this.timer);
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    if (this.refresh !== undefined) cancelAnimationFrame(this.refresh);
    this.refresh = undefined;
    this.velocity = 0;
  }
  readonly cancel = () => {
    this.stop();
    this.interruptInput?.();
    this.holding = false;
    this.target = this.shown = undefined;
    this.svg?.removeAttribute("data-viewport-moving");
    this.paint();
  };
  private readonly commit = () => {
    if (!this.target) return;
    const { chromosome } = this.target;
    const length = this.store.getState().assembly.chromosomes[chromosome];
    const size = Math.round(span(this.target));
    const start = clamp(Math.round(this.target.start), 0, length - size);
    const { region, setRegion } = this.store.getState();
    if (
      (region.start === start && region.end === start + size) ||
      !setRegion({ chromosome, start, end: start + size }).ok
    )
      this.cancel();
  };
}
