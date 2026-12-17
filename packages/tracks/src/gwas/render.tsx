import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { BigBedIntervalCoverage } from "../shared/bigBedIntervalCoverage";
import { IntervalTrackRows } from "../shared/intervalTrackRows";
import type { IntervalDisplay } from "../shared/layout/intervalRows";
import { GwasDetails } from "./details";
import type { GwasAssociation, GwasConfig } from "./schema";
import type { GwasData } from "./source";

type Props = TrackRendererProps<GwasConfig, GwasData>;
const messages = {
  density: "GWAS association density · zoom in for details",
  empty: "No GWAS associations in view",
  zoom: "Zoom in to see GWAS associations",
};

export function PackedGwas(props: Props) {
  return <GwasTrack {...props} display="pack" />;
}

export function FullGwas(props: Props) {
  return <GwasTrack {...props} display="full" />;
}

export function SquishedGwas(props: Props) {
  return <GwasTrack {...props} display="squish" />;
}

export function DenseGwas(props: Props) {
  return <GwasTrack {...props} display="dense" />;
}

function GwasTrack({ data, ...props }: Props & { display: IntervalDisplay }) {
  if (data.kind !== "items") {
    return <BigBedIntervalCoverage {...props} data={data} graphHeight={18} messages={messages} />;
  }
  return (
    <IntervalTrackRows
      {...props}
      items={data.items}
      featureLabel={associationLabels}
      accessibleName={(item) => (item.trait ? `${item.name}, ${item.trait}` : item.name)}
      renderDetails={(item, close) => <GwasDetails item={item} onClose={close} />}
      emptyMessage={messages.empty}
      itemPlural="associations"
    />
  );
}

function associationLabels(item: GwasAssociation, display: IntervalDisplay) {
  const text = display === "full" && item.trait ? `${item.name} — ${item.trait}` : item.name;
  const shortened = text.length > 72 ? `${text.slice(0, 71)}…` : text;
  return shortened === item.name ? [item.name] : [shortened, item.name];
}
