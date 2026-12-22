import { lazy, Suspense, useId, useMemo } from "react";
import Box from "@mui/material/Box";
import LinearProgress from "@mui/material/LinearProgress";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ColorDot } from "../../../shared/ui/ColorDot";
import { StatusMessage } from "../../../shared/ui/StatusMessage";
import {
  ccreClasses,
  ccreZScoresQuery,
  coreCollectionClasses,
  type CcreClass,
  type CcreZScoresReply,
} from "../ccreActivity";
import { useScreenQuery } from "../screenQuery";

// The plotting library is large, so it loads only once a cCRE's details are shown.
const ProportionsBar = lazy(() =>
  import("@weng-lab/visualization").then(({ ProportionsBar }) => ({ default: ProportionsBar })),
);

const classOf = new Map<string, (typeof ccreClasses)[number]>(
  ccreClasses.map((ccreClass) => [ccreClass.code, ccreClass]),
);
const colorOf = (code: string) => classOf.get(code)!.color;
const nameOf = (code: string) => classOf.get(code)!.name;

const title = "Classification Proportions, Core Collection";

/**
 * How SCREEN classifies a cCRE across the Core Collection's biosamples, as the bar on its page
 * shows it, with each class's count beside it. Signed-out users are asked to sign in, and it
 * shows nothing where the app has no key for SCREEN.
 */
export function CcreClassProportions({
  assembly,
  accession,
}: {
  /** SCREEN's name for the assembly, such as `GRCh38`. */
  assembly: string;
  accession: string;
}) {
  const heading = useId();
  const lookup = useScreenQuery<CcreZScoresReply>(ccreZScoresQuery, { assembly, accession });
  const reply = lookup.status === "loaded" ? lookup.data : undefined;
  const counts = useMemo(() => reply && coreCollectionClasses(reply), [reply]);
  const total = counts ? Object.values(counts).reduce((sum, count) => sum + count, 0) : 0;
  // Without SCREEN's key, the app shows nothing from SCREEN rather than an error to fix.
  if (lookup.status === "unavailable") return null;

  return (
    <Stack component="section" aria-labelledby={heading} spacing={1.5}>
      <Typography id={heading} variant="subtitle2" component="h3">
        {title}
      </Typography>
      {lookup.status === "signed-out" ? (
        <StatusMessage message="Sign in to see how SCREEN classifies this cCRE in each biosample." />
      ) : lookup.status === "failed" ? (
        <StatusMessage tone="error" message="SCREEN's classifications could not be loaded." />
      ) : lookup.status === "loaded" && total === 0 ? (
        <StatusMessage message="No Core Collection biosample has data for this cCRE." />
      ) : (
        <>
          <Suspense fallback={<LinearProgress />}>
            <ProportionsBar
              data={counts ?? emptyCounts}
              loading={!counts}
              tooltipTitle={title}
              getColor={colorOf}
              formatLabel={nameOf}
            />
          </Suspense>
          {counts && (
            <>
              <Typography variant="body2" color="text.secondary">
                {total} {total === 1 ? "biosample" : "biosamples"} with DNase, H3K4me3, H3K27ac, and
                CTCF data
              </Typography>
              <Box
                component="ul"
                sx={{
                  m: 0,
                  p: 0,
                  listStyle: "none",
                  display: "flex",
                  flexWrap: "wrap",
                  columnGap: 2,
                  rowGap: 0.75,
                }}
              >
                {ccreClasses.map(
                  ({ code, name, color }) =>
                    counts[code] > 0 && (
                      <Box
                        component="li"
                        key={code}
                        sx={{ display: "flex", alignItems: "center", gap: 0.75 }}
                      >
                        <ColorDot color={color} size={10} />
                        <Typography variant="body2">
                          {name}{" "}
                          <Box component="span" sx={{ color: "text.secondary" }}>
                            {counts[code]}
                          </Box>
                        </Typography>
                      </Box>
                    ),
                )}
              </Box>
            </>
          )}
        </>
      )}
    </Stack>
  );
}

const emptyCounts = {} as Record<CcreClass, number>;
