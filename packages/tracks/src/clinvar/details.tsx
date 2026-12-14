import { useEffect, useState } from "react";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";
import { useGenomeBrowser } from "@weng-lab/genomebrowser";
import { FeatureDetailsDialog, FeatureDetailsPane } from "../shared/details/featureDetails";
import { TrackTooltip } from "../shared/tooltips/trackTooltip";
import { formatGenomicInterval } from "../shared/tooltips/trackTooltipFormatters";
import type {
  ClinVarSubmissionLoader,
  ClinVarInterpretation,
  ClinVarItem,
  ClinVarSubmission,
  ClinVarVariant,
} from "./fetch";
import { significanceLabels, type ClinVarConfig } from "./schema";

const entities: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

/** UCSC includes formatting tags and entities. Render their text as React content. */
function sourceText(value: string) {
  return value
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity: string, name: string) => {
      if (!name.startsWith("#")) return Object.hasOwn(entities, name) ? entities[name] : entity;
      const digitStart = name[1]?.toLowerCase() === "x" ? 2 : 1;
      const code = Number.parseInt(name.slice(digitStart), digitStart === 2 ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    })
    .trim();
}

function title(item: ClinVarItem) {
  if (item.kind === "merged") return `Merged ${item.variants.length} ClinVar variants`;
  if (item.kind === "interpretation") return item.changes || item.name;
  return sourceText(item.origName.split("|").slice(1).join("|")) || item.name;
}

function location(item: ClinVarItem) {
  if (item.start !== item.end) return formatGenomicInterval(item.start, item.end, item.chromosome);
  if (item.start === 0) return `${item.chromosome}:1 (insertion before this base)`;
  return `${item.chromosome}:${item.start.toLocaleString("en-US")} (insertion after this base)`;
}

function category(score: number) {
  return significanceLabels.find(({ value }) => value === score)?.description ?? "";
}

export function ClinVarTooltip({ item }: { item: ClinVarItem }) {
  const source = "_mouseOver" in item ? sourceText(item._mouseOver) : "";
  const rows = [{ label: "Location", value: location(item) }];
  if (item.kind === "merged")
    rows.push({ label: "Variants", value: "Select to inspect the merged annotations." });
  if (item.kind === "interpretation")
    rows.push(
      { label: "Significance", value: category(item.score) },
      { label: "Submissions", value: item.subIds.length.toLocaleString("en-US") },
    );
  rows.push(
    ...source
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 5)
      .map((line) => {
        if (item.kind === "interpretation") return { label: abbreviate(line, 110), value: "" };
        const colon = line.indexOf(": ");
        return colon > 0
          ? { label: line.slice(0, colon), value: abbreviate(line.slice(colon + 2), 110) }
          : { label: "", value: abbreviate(line, 110) };
      }),
  );
  return (
    <TrackTooltip
      title={abbreviate(title(item), 110)}
      titleColor={"reserved" in item ? item.reserved : undefined}
      rows={rows}
    />
  );
}

function abbreviate(text: string, length: number) {
  return text.length <= length ? text : text.slice(0, length - 3) + "...";
}

export type ClinVarSelection =
  | { item: Exclude<ClinVarItem, { kind: "interpretation" }> }
  | {
      item: Extract<ClinVarItem, { kind: "interpretation" }>;
      loadSubmissions: ClinVarSubmissionLoader;
    };

type DetailsProps = { selection: ClinVarSelection; submissionUrl: string };

/** A selected annotation's details in the track's own window, for hosts that don't show them. */
export function ClinVarDialog({ onClose, ...props }: DetailsProps & { onClose: () => void }) {
  return (
    <FeatureDetailsDialog title={title(props.selection.item)} maxWidth="md" onClose={onClose}>
      <ClinVarDetails {...props} />
    </FeatureDetailsDialog>
  );
}

/**
 * A selected annotation's details in the host's container, such as a side panel tab. It follows
 * the track's configuration, which can change while it shows: a new source drops the details for
 * good, as it closes the window, and a new submission source reloads the submissions.
 */
export function ClinVarDetailsPane({
  trackId,
  url,
  selection,
}: {
  trackId: string;
  /** The source the annotation was selected from. */
  url: string;
  selection: ClinVarSelection;
}) {
  const { useTrackStore } = useGenomeBrowser();
  const config = useTrackStore(
    (state) => state.getTrack(trackId)?.config as ClinVarConfig | undefined,
  );
  // Once the source changes, the selection never applies again, even if the old source returns,
  // as the window closed for good. The browser keeps this content mounted while its tab is open.
  const [stale, setStale] = useState(false);
  if (config && config.url !== url && !stale) setStale(true);
  // The browser renders this only while the track exists; the check narrows the type.
  if (!config) return null;
  if (stale)
    return (
      <Typography variant="body2" color="text.secondary">
        The track's source changed. Select a feature in this track to see its details.
      </Typography>
    );
  return (
    <FeatureDetailsPane title={title(selection.item)}>
      <ClinVarDetails
        key={config.submissionUrl}
        selection={selection}
        submissionUrl={config.submissionUrl}
      />
    </FeatureDetailsPane>
  );
}

function ClinVarDetails({ selection, submissionUrl }: DetailsProps) {
  const { item } = selection;
  const [selectedVariant, setSelectedVariant] = useState<ClinVarVariant>();
  return (
    <Stack spacing={2}>
      <Typography variant="body2">{location(item)}</Typography>
      {item.kind === "merged" &&
        (selectedVariant ? (
          <>
            <Button onClick={() => setSelectedVariant(undefined)}>
              Back to merged annotations
            </Button>
            <VariantDetails variant={selectedVariant} />
          </>
        ) : (
          <Stack alignItems="flex-start">
            {item.variants.map((variant) => (
              <Button
                key={`${variant._variantId}:${variant.name}:${variant.start}:${variant.end}`}
                onClick={() => setSelectedVariant(variant)}
              >
                {variant.name} · {variant.type} ·{" "}
                {formatGenomicInterval(variant.start, variant.end, variant.chromosome)}
              </Button>
            ))}
          </Stack>
        ))}
      {item.kind === "variant" && <VariantDetails variant={item} />}
      {"loadSubmissions" in selection && (
        <InterpretationDetails
          item={selection.item}
          url={submissionUrl}
          loadSubmissions={selection.loadSubmissions}
        />
      )}
    </Stack>
  );
}

function VariantDetails({ variant }: { variant: ClinVarVariant }) {
  return (
    <>
      <DetailsFields
        rows={[
          ["Variant", variant.origName.split("|").slice(1).join("|") || variant.name],
          ["Variation ID", variant._variantId > 0 ? String(variant._variantId) : ""],
          ["ClinVar accession", variant._vcvIdVersion || variant.vcvId],
          ["Variant type", variant.type],
          ["Clinical significance", variant.clinSign],
          ["Review status", variant.reviewStatus],
          ["Review stars", String(variant._starCount)],
          ["Gene", variant.geneId],
          ["Length", `${variant._varLen.toLocaleString("en-US")} bp`],
          [
            "VCF position and alleles",
            variant.vcfDesc === `${variant.chromosome}:-1:na>na` ? "" : variant.vcfDesc,
          ],
          ["Molecular consequence", variant.molConseq],
          ["Allele origin", variant.origin],
          ["Conditions", variant.phenotypeList],
          ["Submitters", variant.numSubmit],
          ["Last evaluated", variant.lastEval],
          ["dbSNP ID", variant.snpId],
          ["dbVar ID", variant._dbVarSsvId || variant.nsvId],
          ["Somatic clinical impact", variant.aggrSomClassImpact],
          ["Oncogenicity", variant.aggrSomClassOnc],
        ]}
      />
      <VariationLink id={variant._variantId} />
    </>
  );
}

function InterpretationDetails({
  item,
  url,
  loadSubmissions,
}: {
  item: ClinVarInterpretation;
  url: string;
  loadSubmissions: ClinVarSubmissionLoader;
}) {
  const [result, setResult] = useState<{ rows: ClinVarSubmission[] } | { error: string }>();
  useEffect(() => {
    const controller = new AbortController();
    void loadSubmissions(url, item, controller.signal).then(
      (rows) => {
        if (!controller.signal.aborted) setResult({ rows });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult({ error: error instanceof Error ? error.message : "Unknown error" });
      },
    );
    return () => controller.abort();
  }, [item, url, loadSubmissions]);

  return (
    <>
      <DetailsFields
        rows={[
          ["Clinical significance", category(item.score)],
          ["Submissions", String(item.subIds.length)],
          ["Variant IDs", item.variantIds.join(", ")],
        ]}
      />
      {item.variantIds.map((id) => (
        <VariationLink key={id} id={id} />
      ))}
      {result === undefined && (
        <Typography component="output">Loading ClinVar submissions…</Typography>
      )}
      {result && "error" in result && (
        <Typography role="alert">Could not load submissions. {result.error}</Typography>
      )}
      {result && "rows" in result && result.rows.length === 0 && (
        <Typography>No matching submissions were found in the cross-reference file.</Typography>
      )}
      {result &&
        "rows" in result &&
        result.rows.map((row) => (
          <Stack
            key={`${row.varId}:${row.scv}:${row.repPhenoInfo}:${row.subPhenoInfo}`}
            component="section"
            spacing={1}
          >
            <Typography variant="subtitle1" component="h3">
              {row.scv}
            </Typography>
            <DetailsFields
              rows={[
                ["Variant", row.origName.split("|").slice(1).join("|") || row.name],
                ["Variation ID", String(row.varId)],
                ["Clinical significance", row.clinSign],
                ["Submitter", row.submitter],
                ["Condition", row.repPhenoInfo || row.subPhenoInfo],
                ["Review status", row.revStatus || row.reviewStatus],
                ["Last evaluated", row.dateLastEval],
                ["Collection method", row.collMethod],
                ["Explanation", row.explOfInterp],
              ]}
            />
          </Stack>
        ))}
    </>
  );
}

function DetailsFields({ rows }: { rows: [string, string][] }) {
  return (
    <Box
      component="dl"
      sx={{
        m: 0,
        display: "grid",
        gridTemplateColumns: "minmax(105px, 1fr) 3fr",
        gap: 1,
      }}
    >
      {rows.map(([label, raw]) => {
        const value = sourceText(raw);
        return (
          value &&
          value !== "-" && (
            <Box key={label} sx={{ display: "contents" }}>
              <Typography component="dt" variant="body2" color="text.secondary">
                {label}
              </Typography>
              <Typography component="dd" variant="body2" sx={{ m: 0, overflowWrap: "anywhere" }}>
                {value}
              </Typography>
            </Box>
          )
        );
      })}
    </Box>
  );
}

function VariationLink({ id }: { id: number }) {
  if (id <= 0) return null;
  return (
    <Link
      href={`https://www.ncbi.nlm.nih.gov/clinvar/variation/${id}/`}
      target="_blank"
      rel="noopener noreferrer"
    >
      ClinVar variation {id}
    </Link>
  );
}
