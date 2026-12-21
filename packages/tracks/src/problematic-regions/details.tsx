import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { TrackDetailsComponent } from "@weng-lab/genomebrowser";
import { FeatureDetailsDialog } from "../shared/FeatureDetailsDialog";
import { DetailsFields, FeatureDetailsPane } from "../shared/featureDetails";
import { TrackTooltip } from "../shared/tooltips";
import { regionLocation, regionName, regionTitle } from "./presentation";
import type { ProblematicRegion, ProblematicRegionsConfig } from "./schema";

const descriptions = {
  encBlacklist:
    "ENCODE flags these regions for anomalous sequencing signals. Functional genomics analyses may exclude them.",
  grcExclusions:
    "The Genome Reference Consortium flags problematic reference sequences, including false duplications and contamination.",
};

function regionRows(item: ProblematicRegion) {
  return [
    { label: "Location", value: regionLocation(item) },
    { label: "Length", value: `${(item.end - item.start).toLocaleString("en-US")} bp` },
  ];
}

export function ProblematicRegionTooltip({ item }: { item: ProblematicRegion }) {
  return <TrackTooltip title={regionName(item)} rows={regionRows(item)} />;
}

function RegionDetails({
  item,
  config,
}: {
  item: ProblematicRegion;
  config: ProblematicRegionsConfig;
}) {
  return (
    <>
      <DetailsFields rows={[{ label: "Assembly", value: "hg38" }, ...regionRows(item)]} />
      <Typography variant="body2">{descriptions[config.dataset]}</Typography>
      <Link href={config.url} target="_blank" rel="noopener noreferrer">
        BigBed data source
      </Link>
      <Link
        href={`https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&g=${config.dataset}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        UCSC track documentation
      </Link>
    </>
  );
}

export function ProblematicRegionDialog({
  item,
  config,
  onClose,
}: {
  item: ProblematicRegion;
  config: ProblematicRegionsConfig;
  onClose: () => void;
}) {
  return (
    <FeatureDetailsDialog title={regionTitle(item)} maxWidth="sm" onClose={onClose}>
      <RegionDetails item={item} config={config} />
    </FeatureDetailsDialog>
  );
}

export const ProblematicRegionDetails: TrackDetailsComponent<
  ProblematicRegion,
  ProblematicRegionsConfig
> = ({ item, context }) => (
  <FeatureDetailsPane title={regionTitle(item)}>
    <RegionDetails item={item} config={context.config} />
  </FeatureDetailsPane>
);
