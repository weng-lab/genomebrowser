import Link from "@mui/material/Link";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import type { TrackDetailsComponent } from "@weng-lab/genomebrowser";
import { FeatureDetailsDialog } from "../shared/FeatureDetailsDialog";
import { DetailsFields, FeatureDetailsPane } from "../shared/featureDetails";
import { formatGenomicInterval, sourceText, TrackTooltip } from "../shared/tooltips";
import {
  cnvLink,
  featureName,
  formatFrequency,
  itemColor,
  transcriptLink,
  variantLink,
  variantShape,
} from "./presentation";
import type { Cnv, GnomadConfig, GnomadItem, Transcript, Variant } from "./schema";

function rows(values: Record<string, string | number | undefined>) {
  return Object.entries(values).flatMap(([label, value]) => {
    const text =
      typeof value === "number" ? value.toLocaleString("en-US") : sourceText(value ?? "");
    return text ? [{ label, value: text }] : [];
  });
}

function location(item: GnomadItem) {
  return item.kind === "variant"
    ? `${item.chromosome}:${item._startPos.toLocaleString("en-US")}`
    : formatGenomicInterval(item.start, item.end, item.chromosome);
}

function cnvSize(item: Cnv) {
  const size = Math.abs(item.svlen ?? item.end - item.start);
  if (size < 1_000) return `${size.toLocaleString("en-US")} bp`;
  if (size < 1_000_000) return `${(size / 1_000).toPrecision(4)} kb`;
  return `${(size / 1_000_000).toPrecision(4)} Mb`;
}

function variantInfo(item: Variant) {
  return {
    Position: location(item),
    "Variant type": variantShape(item),
    Reference: item.ref,
    Alternate: item.alt,
    dbSNP: item.rsId,
    Genes: item.genes.join(", "),
    Annotation: item.annot,
    Consequences: item.variation_type.join(", "),
  };
}

function cnvInfo(item: Cnv) {
  return {
    Position: location(item),
    Type: item.svtype,
    Size: cnvSize(item),
    Genes: item.genes.join(", "),
  };
}

function transcriptInfo(item: Transcript) {
  return {
    Gene: item.geneName,
    Position: location(item),
    Strand: item.strand,
    Exons: item.blockCount,
  };
}

function constraintValues(item: Transcript) {
  return item.kind === "lof"
    ? { LOEUF: item._loeuf, pLI: item._pli }
    : { "Missense Z-score": item._zscore };
}

export function GnomadTooltip({ item }: { item: GnomadItem }) {
  const values =
    item.kind === "variant"
      ? {
          ...variantInfo(item),
          "Allele frequency": formatFrequency(item.AF),
          "Allele count": item.AC,
          "Allele number": item.AN,
          "Homozygous alternate": item.nhomalt,
        }
      : item.kind === "cnv"
        ? {
            ...cnvInfo(item),
            "Sample count": item.sc,
            "Sample number": item.sn,
            "Site frequency": formatFrequency(item.sf),
          }
        : { ...transcriptInfo(item), ...constraintValues(item) };
  return <TrackTooltip title={featureName(item)} rows={rows(values)} />;
}

function Section({
  title,
  values,
}: {
  title: string;
  values: Record<string, string | number | undefined>;
}) {
  const fields = rows(values);
  if (!fields.length) return null;
  return (
    <section>
      <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>
        {title}
      </Typography>
      <DetailsFields rows={fields} />
    </section>
  );
}

function ExternalLink({ href, children }: { href?: string; children: string }) {
  return href ? (
    <Link href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </Link>
  ) : null;
}

function VariantDetails({ item }: { item: Variant }) {
  const dataset = item.dataset === "gnomadExomesVariantsV4_1" ? "Exomes" : "Genomes";
  const rsIds = item.rsId?.split(/[,;\s]+/).filter((id) => /^rs\d+$/i.test(id)) ?? [];
  return (
    <>
      <Section
        title="Variant information"
        values={{
          Dataset: `gnomAD v4.1.1 ${dataset}`,
          ...variantInfo(item),
          "Quality filters": item.FILTER.join(", "),
        }}
      />
      <Section
        title="Population frequency"
        values={{
          "Allele count": item.AC,
          "Allele number": item.AN,
          "Allele frequency": formatFrequency(item.AF),
          "Filtering allele frequency (95%)": formatFrequency(item.faf95),
          "Homozygous alternate": item.nhomalt,
          "XX homozygous alternate": item.nhomaltX,
          Hemizygous: item.nhemi,
        }}
      />
      <Section
        title="Maximum ancestry-group frequency"
        values={{
          "Ancestry group": item.grpmax,
          "Allele count": item.AC_grpmax,
          "Allele number": item.AN_grpmax,
          "Allele frequency": formatFrequency(item.AF_grpmax),
        }}
      />
      <ExternalLink href={variantLink(item)}>View variant on gnomAD</ExternalLink>
      {rsIds.map((id) => (
        <ExternalLink
          key={id}
          href={`https://www.ncbi.nlm.nih.gov/snp/${id}`}
        >{`View ${id} on dbSNP`}</ExternalLink>
      ))}
    </>
  );
}

function CnvDetails({ item }: { item: Cnv }) {
  const groups = [
    { name: "All samples", count: item.sc, number: item.sn, frequency: item.sf },
    { name: "XX", count: item.sc_xx, number: item.sn_xx, frequency: item.sf_xx },
    { name: "XY", count: item.sc_xy, number: item.sn_xy, frequency: item.sf_xy },
  ].filter(
    ({ count, number, frequency }) =>
      count !== undefined || number !== undefined || frequency !== undefined,
  );
  return (
    <>
      <Section title="CNV information" values={cnvInfo(item)} />
      {groups.length > 0 && (
        <Table size="small" aria-label="Sample frequency">
          <TableHead>
            <TableRow>
              <TableCell>Group</TableCell>
              <TableCell>Count</TableCell>
              <TableCell>Total</TableCell>
              <TableCell>Site frequency</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {groups.map(({ name, count, number, frequency }) => (
              <TableRow key={name}>
                <TableCell component="th" scope="row">
                  {name}
                </TableCell>
                <TableCell>{count?.toLocaleString("en-US") ?? "—"}</TableCell>
                <TableCell>{number?.toLocaleString("en-US") ?? "—"}</TableCell>
                <TableCell>{formatFrequency(frequency) ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <ExternalLink href={cnvLink(item.name)}>View CNV on gnomAD</ExternalLink>
    </>
  );
}

const metric = "(NA|[+-]?[0-9]+(?:\\.[0-9]+)?(?:e[+-]?[0-9]+)?)";
const metricPattern = new RegExp(
  `^\\w+ exp: ${metric}, obs: ${metric}, (?:Z|pLI) = ${metric}, o/e = ${metric} \\((NA|${metric} - ${metric})\\)$`,
  "i",
);

function constraintMetrics(value: string | undefined) {
  const match = value?.match(metricPattern);
  if (!match) return { Metrics: value };
  const available = (text: string) => (text.toUpperCase() === "NA" ? undefined : text);
  return {
    Expected: available(match[1]),
    Observed: available(match[2]),
    "Observed/expected": available(match[4]),
    "Confidence interval": available(match[5]),
  };
}

function TranscriptDetails({ item }: { item: Transcript }) {
  const quality = Object.fromEntries(
    (item.qualityMetrics ?? "").split(", ").flatMap((field) => {
      const separator = field.indexOf(": ");
      if (separator === -1) return [];
      const value = field.slice(separator + 2);
      return value === "NA" ? [] : [[field.slice(0, separator), value]];
    }),
  );
  return (
    <>
      <Section title="Transcript information" values={transcriptInfo(item)} />
      <Section
        title={item.kind === "lof" ? "Loss-of-function constraint" : "Missense constraint"}
        values={{
          ...constraintValues(item),
          ...constraintMetrics(item.kind === "lof" ? item.pLoF : item.missense),
        }}
      />
      <Section title="Synonymous constraint" values={constraintMetrics(item.synonymous)} />
      <Section
        title="Quality information"
        values={{
          "Constraint flags": item.constraintFlags,
          "Gene flags": item.geneFlags,
          ...quality,
        }}
      />
      <ExternalLink href={transcriptLink(item.name)}>View transcript</ExternalLink>
    </>
  );
}

function GnomadDetailsBody({ item }: { item: GnomadItem }) {
  if (item.kind === "variant") return <VariantDetails item={item} />;
  if (item.kind === "cnv") return <CnvDetails item={item} />;
  return <TranscriptDetails item={item} />;
}

export function GnomadDialog({ item, close }: { item: GnomadItem; close: () => void }) {
  return (
    <FeatureDetailsDialog title={featureName(item)} onClose={close} maxWidth="sm">
      <GnomadDetailsBody item={item} />
    </FeatureDetailsDialog>
  );
}

export const GnomadDetails: TrackDetailsComponent<GnomadItem, GnomadConfig> = ({
  item,
  context: { config, base },
}) => (
  <FeatureDetailsPane
    title={featureName(item)}
    color={config.colorMode === "source" ? itemColor(item) : base.color}
  >
    <GnomadDetailsBody item={item} />
  </FeatureDetailsPane>
);
