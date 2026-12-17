import Link from "@mui/material/Link";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import type { TrackDetailsComponent, TrackTooltipComponent } from "@weng-lab/genomebrowser";
import { FeatureDetailsDialog } from "../shared/FeatureDetailsDialog";
import { DetailsFields, FeatureDetailsPane } from "../shared/featureDetails";
import { formatGenomicInterval, TrackTooltip } from "../shared/tooltips";
import {
  allele,
  classLabels,
  consequence,
  formatMaf,
  frequency,
  propertyLabels,
} from "./presentation";
import { dbSnpDatasets, frequencySources, type DbSnpConfig, type DbSnpVariant } from "./schema";

function location(item: DbSnpVariant) {
  return item.start === item.end
    ? `${item.chromosome}: between bases ${item.start.toLocaleString("en-US")} and ${(item.start + 1).toLocaleString("en-US")}`
    : formatGenomicInterval(item.start, item.end, item.chromosome);
}

function properties(item: DbSnpVariant) {
  return item.ucscNotes.map((note) => propertyLabels[note] ?? note).join(", ");
}

function summaryRows(item: DbSnpVariant) {
  return [
    { label: "Location", value: location(item) },
    { label: "Reference", value: allele(item.ref) },
    { label: "Alternate", value: item.alts.map(allele).join(", ") || "None reported" },
    { label: "Class", value: classLabels[item.class] },
    { label: "Consequence", value: consequence(item.maxFuncImpact).label },
  ];
}

function compact(text: string, maxLength = 72) {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1)}…`;
}

export const DbSnpTooltip: TrackTooltipComponent<DbSnpVariant, DbSnpConfig> = ({
  item,
  context: { config },
}) => {
  const selected = frequency(item, config.frequencySource);
  const notes = properties(item);
  return (
    <TrackTooltip
      title={item.name}
      titleColor={consequence(item.maxFuncImpact).color}
      rows={[
        ...summaryRows(item).map((row) => ({ ...row, value: compact(row.value) })),
        { label: "Source", value: config.frequencySource },
        { label: "MAF", value: selected ? formatMaf(selected.maf) : "Unavailable" },
        ...(selected
          ? [
              {
                label: "Major / minor",
                value: compact([selected.major, selected.minor].map(allele).join(" / ")),
              },
            ]
          : []),
        ...(notes ? [{ label: "Properties", value: compact(notes) }] : []),
      ]}
    />
  );
};

/** A variant's details in the track's own window, for hosts that don't show them. */
export function DbSnpDialog({
  item,
  config,
  onClose,
}: {
  item: DbSnpVariant;
  config: DbSnpConfig;
  onClose: () => void;
}) {
  return (
    <FeatureDetailsDialog title={item.name} maxWidth="sm" onClose={onClose}>
      <DbSnpDetailsBody item={item} config={config} />
    </FeatureDetailsDialog>
  );
}

/** A variant's details in the host's container, following the track's frequency source. */
export const DbSnpDetails: TrackDetailsComponent<DbSnpVariant, DbSnpConfig> = ({
  item,
  context,
}) => (
  <FeatureDetailsPane title={item.name}>
    <DbSnpDetailsBody item={item} config={context.config} />
  </FeatureDetailsPane>
);

function DbSnpDetailsBody({ item, config }: { item: DbSnpVariant; config: DbSnpConfig }) {
  const notes = properties(item);
  const start = item.start === item.end ? Math.max(1, item.start) : item.start + 1;
  const end = Math.max(start, item.start === item.end ? item.end + 1 : item.end);
  const position = encodeURIComponent(`${item.chromosome}:${start}-${end}`);
  const frequencies = frequencySources.options.flatMap((source) => {
    const result = frequency(item, source);
    return result ? [{ ...result, source }] : [];
  });
  const rows = [
    ...summaryRows(item),
    ...(item.shiftBases > 0
      ? [{ label: "Placement uncertainty", value: `${item.shiftBases} bp` }]
      : []),
    ...(notes ? [{ label: "Properties", value: notes }] : []),
  ];

  return (
    <>
      <Typography variant="subtitle2">{dbSnpDatasets[config.dataset].title} (hg38)</Typography>
      <DetailsFields rows={rows} />
      {frequencies.length > 0 ? (
        <Table size="small" aria-label="Population allele frequencies">
          <TableHead>
            <TableRow>
              <TableCell>Frequency source</TableCell>
              <TableCell>Major allele</TableCell>
              <TableCell>Minor allele</TableCell>
              <TableCell align="right">MAF</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {frequencies.map(({ source, major, minor, maf }) => (
              <TableRow key={source} selected={source === config.frequencySource}>
                <TableCell component="th" scope="row">
                  {source}
                </TableCell>
                <TableCell sx={{ overflowWrap: "anywhere" }}>{allele(major)}</TableCell>
                <TableCell sx={{ overflowWrap: "anywhere" }}>{allele(minor)}</TableCell>
                <TableCell align="right">{formatMaf(maf)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <Typography variant="body2">No population frequencies reported.</Typography>
      )}
      <Link
        href={`https://www.ncbi.nlm.nih.gov/snp/${item.name}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        View in NCBI dbSNP
      </Link>
      <Link
        href={`https://genome.ucsc.edu/cgi-bin/hgTracks?db=hg38&position=${position}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        View region in UCSC
      </Link>
    </>
  );
}
