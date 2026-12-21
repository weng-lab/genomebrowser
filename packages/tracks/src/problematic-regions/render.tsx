import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { BigBedIntervalCoverage } from "../shared/bigBedIntervalCoverage";
import { IntervalTrackRows } from "../shared/intervalTrackRows";
import type { IntervalDisplay } from "../shared/layout/intervalRows";
import { ProblematicRegionDialog } from "./details";
import { regionName, regionTitle } from "./presentation";
import type { ProblematicRegionsConfig } from "./schema";
import type { ProblematicRegionsData } from "./source";

type Props = TrackRendererProps<ProblematicRegionsConfig, ProblematicRegionsData>;

const messages = {
  density: "Annotation density · zoom in for details",
  empty: "No annotated regions in view",
  zoom: "Zoom in to see annotated regions",
};

export const DenseProblematicRegions = (props: Props) => (
  <ProblematicRegions {...props} display="dense" />
);
export const SquishedProblematicRegions = (props: Props) => (
  <ProblematicRegions {...props} display="squish" />
);
export const PackedProblematicRegions = (props: Props) => (
  <ProblematicRegions {...props} display="pack" />
);
export const FullProblematicRegions = (props: Props) => (
  <ProblematicRegions {...props} display="full" />
);

function ProblematicRegions({ data, config, ...props }: Props & { display: IntervalDisplay }) {
  if (data.kind !== "items") {
    return <BigBedIntervalCoverage {...props} data={data} graphHeight={24} messages={messages} />;
  }
  return (
    <IntervalTrackRows
      {...props}
      config={config}
      items={data.items}
      featureLabel={(item) => {
        const name = regionName(item);
        return name ? [name] : [];
      }}
      accessibleName={regionTitle}
      renderDetails={(item, close) => (
        <ProblematicRegionDialog item={item} config={config} onClose={close} />
      )}
      emptyMessage={messages.empty}
      itemPlural="annotations"
    />
  );
}
