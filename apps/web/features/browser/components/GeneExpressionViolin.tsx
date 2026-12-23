import { lazy, Suspense, useId, useMemo } from "react";
import Box from "@mui/material/Box";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { Distribution, ViolinPoint } from "@weng-lab/visualization";
import { StatusMessage } from "../../../shared/ui/StatusMessage";
import { visuallyHidden } from "../../../shared/ui/theme";
import {
  geneExpressionQuery,
  tissueExpression,
  type ExpressionSample,
  type GeneExpressionReply,
} from "../geneExpression";
import { useScreenQuery } from "../screenQuery";

// The plotting library is large, so it loads only once a gene's details are shown. The cast
// keeps the plot's generic props, which `lazy` drops.
const ViolinPlot = lazy(() =>
  import("@weng-lab/visualization").then(({ ViolinPlot }) => ({ default: ViolinPlot })),
) as unknown as typeof import("@weng-lab/visualization").ViolinPlot;

const formatTpm = (tpm: number) => tpm.toFixed(1);

// The plot lays each tissue's violin in a 26 px row under a 56 px value axis, with 12 px below,
// and scrolls rows that don't fit its height, so it's given room for every row.
const rowHeight = 26;
const axisHeight = 56;
const bottomPadding = 12;
const plotHeight = (rows: number) => axisHeight + rows * rowHeight + bottomPadding;

/**
 * A gene's expression in each tissue as SCREEN's violin plot first shows it, without SCREEN's
 * controls: each experiment's mean TPM, total RNA-seq on GRCh38, tissues with the highest TPM
 * first, one violin to a row, all in view. Hovering a point names its experiment. Screen readers
 * get each tissue's median and highest TPM instead. Signed-out users are asked to sign in, and it
 * shows nothing where the app has no key for SCREEN.
 */
export function GeneExpressionViolin({
  assembly,
  geneId,
}: {
  /** SCREEN's name for the assembly, such as `GRCh38`. */
  assembly: string;
  /** The gene's Ensembl ID without its version. */
  geneId: string;
}) {
  const heading = useId();
  const lookup = useScreenQuery<GeneExpressionReply>(geneExpressionQuery, {
    assembly,
    gene_id: geneId,
  });
  const reply = lookup.status === "loaded" ? lookup.data : undefined;
  const tissues = useMemo(() => reply && tissueExpression(reply, assembly), [reply, assembly]);
  const distributions = useMemo(
    () =>
      tissues?.map(
        ({ tissue, color, samples }): Distribution<ExpressionSample> => ({
          label: tissue,
          violinColor: color,
          data: samples.map((sample) => ({
            value: sample.tpm,
            color,
            radius: 2,
            metadata: sample,
          })),
        }),
      ),
    [tissues],
  );
  const experiments = tissues?.reduce((sum, { samples }) => sum + samples.length, 0) ?? 0;
  // Without SCREEN's key, the app shows nothing from SCREEN rather than an error to fix.
  if (lookup.status === "unavailable") return null;

  return (
    <Stack component="section" aria-labelledby={heading} spacing={1.5}>
      <Typography id={heading} variant="subtitle2" component="h3">
        Gene Expression by Tissue
      </Typography>
      {lookup.status === "signed-out" ? (
        <StatusMessage message="Sign in to see where SCREEN finds this gene expressed." />
      ) : lookup.status === "failed" ? (
        <StatusMessage tone="error" message="SCREEN's expression data could not be loaded." />
      ) : lookup.status === "loaded" && experiments === 0 ? (
        <StatusMessage message="SCREEN has no RNA-seq data for this gene." />
      ) : !tissues || !distributions ? (
        <>
          <Skeleton variant="text" width="70%" />
          <ViolinSkeleton rows={placeholderRows} />
        </>
      ) : (
        <>
          <Typography variant="body2" color="text.secondary">
            {assembly === "GRCh38" ? "Total RNA-seq" : "RNA-seq"} TPM in {experiments}{" "}
            {experiments === 1 ? "experiment" : "experiments"}, each the mean of its replicates
          </Typography>
          {/* While the plotting library loads, the placeholder has a row for each tissue. */}
          <Suspense fallback={<ViolinSkeleton rows={tissues.length} />}>
            <Box aria-hidden sx={{ height: plotHeight(tissues.length), minWidth: 0 }}>
              <ViolinPlot
                distributions={distributions}
                loading={false}
                // The details name the gene; a longer title is cut off in a narrow panel.
                axisLabel="TPM"
                orientation="horizontal"
                labelOrientation="horizontal"
                violinProps={{ bandwidth: "scott", showAllPoints: true, jitter: 10 }}
                crossProps={{ outliers: "all" }}
                pointTooltipBody={pointTooltip}
              />
            </Box>
          </Suspense>
          <Box component="ul" sx={visuallyHidden}>
            {tissues.map(({ tissue, samples, median, max }) => (
              <li key={tissue}>
                {tissue}: {samples.length} {samples.length === 1 ? "experiment" : "experiments"},
                median {formatTpm(median)} TPM, highest {formatTpm(max)} TPM
              </li>
            ))}
          </Box>
        </>
      )}
    </Stack>
  );
}

/** How many rows the placeholder shows before the gene's tissues are known. */
const placeholderRows = 8;

/**
 * A placeholder in the plot's shape while it loads: the value axis, then a row for each tissue,
 * its name beside a bar, shorter down the rows as the tissues are sorted. It is as tall as the
 * plot will be for that many rows.
 */
function ViolinSkeleton({ rows }: { rows: number }) {
  return (
    <Box
      component="output"
      aria-label="Loading gene expression"
      aria-busy
      sx={{ display: "block", height: plotHeight(rows), minWidth: 0 }}
    >
      <Box sx={{ height: axisHeight, display: "flex", flexDirection: "column", gap: 1 }}>
        <Skeleton variant="text" width="45%" sx={{ alignSelf: "center" }} />
        <Skeleton variant="rectangular" height={2} sx={{ ml: 10 }} />
      </Box>
      {Array.from({ length: rows }, (_, row) => (
        <Box key={row} sx={{ height: rowHeight, display: "flex", alignItems: "center", gap: 2 }}>
          <Skeleton variant="text" width={64} sx={{ flexShrink: 0 }} />
          <Skeleton
            variant="rounded"
            height={rowHeight / 2}
            sx={{ width: `${Math.max(20, 90 - (row * 70) / Math.max(rows - 1, 1))}%` }}
          />
        </Box>
      ))}
    </Box>
  );
}

function pointTooltip(point: ViolinPoint<ExpressionSample>) {
  return (
    <Box sx={{ maxWidth: 300 }}>
      {point.outlier && (
        <div>
          <strong>Outlier</strong>
        </div>
      )}
      <div>
        <strong>Accession:</strong> {point.metadata?.accession}
      </div>
      <div>
        <strong>Biosample:</strong> {point.metadata?.biosample}
      </div>
      <div>
        <strong>TPM:</strong> {formatTpm(point.value)}
      </div>
    </Box>
  );
}
