import { lazy, Suspense, useId, useMemo } from "react";
import Box from "@mui/material/Box";
import LinearProgress from "@mui/material/LinearProgress";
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
const axisAndPadding = 56 + 12;
const loadingHeight = 200;

/**
 * A gene's expression in each tissue as SCREEN's violin plot first shows it, without SCREEN's
 * controls: each experiment's mean TPM, total RNA-seq on GRCh38, tissues with the highest TPM
 * first, one violin to a row, all in view. Hovering a point names its experiment. Screen readers
 * get each tissue's median and highest TPM instead. Signed-out users are asked to sign in.
 */
export function GeneExpressionViolin({
  assembly,
  geneId,
  geneName,
}: {
  /** SCREEN's name for the assembly, such as `GRCh38`. */
  assembly: string;
  /** The gene's Ensembl ID without its version. */
  geneId: string;
  geneName: string;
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

  return (
    <Stack component="section" aria-labelledby={heading} spacing={1}>
      <Typography id={heading} variant="subtitle2" component="h3">
        Gene Expression by Tissue
      </Typography>
      {lookup.status === "signed-out" ? (
        <StatusMessage message="Sign in to see where SCREEN finds this gene expressed." />
      ) : lookup.status === "failed" ? (
        <StatusMessage tone="error" message="SCREEN's expression data could not be loaded." />
      ) : lookup.status === "loaded" && experiments === 0 ? (
        <StatusMessage message="SCREEN has no RNA-seq data for this gene." />
      ) : (
        <>
          {tissues && (
            <Typography variant="body2" color="text.secondary">
              {assembly === "GRCh38" ? "Total RNA-seq" : "RNA-seq"} TPM in {experiments}{" "}
              {experiments === 1 ? "experiment" : "experiments"}, each the mean of its replicates
            </Typography>
          )}
          <Box
            aria-hidden
            sx={{
              height: tissues ? axisAndPadding + tissues.length * rowHeight : loadingHeight,
              minWidth: 0,
            }}
          >
            <Suspense fallback={<LinearProgress />}>
              <ViolinPlot
                distributions={distributions ?? []}
                loading={!distributions}
                axisLabel={`${geneName} Expression: TPM`}
                orientation="horizontal"
                labelOrientation="horizontal"
                violinProps={{ bandwidth: "scott", showAllPoints: true, jitter: 10 }}
                crossProps={{ outliers: "all" }}
                pointTooltipBody={pointTooltip}
              />
            </Suspense>
          </Box>
          {tissues && (
            <Box component="ul" sx={visuallyHidden}>
              {tissues.map(({ tissue, samples, median, max }) => (
                <li key={tissue}>
                  {tissue}: {samples.length} {samples.length === 1 ? "experiment" : "experiments"},
                  median {formatTpm(median)} TPM, highest {formatTpm(max)} TPM
                </li>
              ))}
            </Box>
          )}
        </>
      )}
    </Stack>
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
