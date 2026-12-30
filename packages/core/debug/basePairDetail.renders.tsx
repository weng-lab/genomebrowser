// @vitest-environment jsdom
import { renderWithProbe, type Probe } from "@weng-lab/render-probe";
import { afterEach, it } from "vitest";
import { z } from "zod";
import {
  GenomeBrowser,
  createBrowserStore,
  createTrackStore,
  defineTrackModule,
  useBasePairDetail,
} from "../src/lib";

function DetailConsumer() {
  const detail = useBasePairDetail();
  return <text>{detail ? "bases" : "signal"}</text>;
}
function UnrelatedConsumer() {
  return <text>unrelated</text>;
}
let probe: Probe | undefined;
afterEach(() => probe?.unmount());
it("measures central setting and width changes", async () => {
  const detailModule = defineTrackModule({
    type: "detail",
    configSchema: z.object({}),
    fetch: async () => null,
    render: { full: DetailConsumer },
  });
  const unrelatedModule = defineTrackModule({
    type: "unrelated",
    configSchema: z.object({}),
    fetch: async () => null,
    render: { full: UnrelatedConsumer },
  });
  const browserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 10000 } },
    region: { chromosome: "chr1", start: 0, end: 100 },
    trackWidth: 1000,
  });
  const trackStore = createTrackStore({
    modules: [detailModule, unrelatedModule],
    tracks: [
      ...["a", "b"].map((id) => detailModule.create({ base: { id, title: id }, config: {} })),
      unrelatedModule.create({ base: { id: "c", title: "c" }, config: {} }),
    ],
  });
  probe = await renderWithProbe(
    <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
  );
  // setBasePairDetail changes the shared decision without changing geometry. All
  // fetchers receive new eligibility. Each DetailConsumer renders once for the
  // gate and once for its result; other content renders once for its result.
  // Geometry components do no work.
  const changed = await probe.measure(() =>
    browserStore.getState().setBasePairDetail({ maxVisibleBases: 99 }),
  );
  console.log(
    "changed",
    changed.pick(
      "BrowserProvider",
      "BrowserCanvas",
      "TrackContent",
      "DetailConsumer",
      "UnrelatedConsumer",
    ),
  );
  // A cutoff edit which leaves eligibility unchanged must do no rendering work.
  const unchanged = await probe.measure(() =>
    browserStore.getState().setBasePairDetail({ maxVisibleBases: 98 }),
  );
  console.log(
    "unchanged",
    unchanged.pick(
      "BrowserProvider",
      "BrowserCanvas",
      "TrackContent",
      "DetailConsumer",
      "UnrelatedConsumer",
    ),
  );
  await probe.measure(() => browserStore.getState().setBasePairDetail({ maxVisibleBases: 100 }));
  // setTrackWidth crosses the exit guard. Content first receives its new width,
  // then hook consumers receive the measured-width decision before paint.
  const resized = await probe.measure(() => browserStore.getState().setTrackWidth(599));
  console.log(
    "resized",
    resized.pick(
      "BrowserProvider",
      "BrowserCanvas",
      "TrackContent",
      "DetailConsumer",
      "UnrelatedConsumer",
    ),
  );
});
