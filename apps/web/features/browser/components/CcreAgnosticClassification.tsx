import { useId } from "react";
import Box from "@mui/material/Box";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ColorDot } from "../../../shared/ui/ColorDot";
import { ccreClasses, type CellTypeAgnosticClassification } from "../ccreActivity";

const classOf = new Map<string, (typeof ccreClasses)[number]>(
  ccreClasses.map((ccreClass) => [ccreClass.code, ccreClass]),
);

/** The assays SCREEN shows a cCRE's highest z-score in, so rows hold their place while loading. */
const assays = ["DNase", "ATAC", "H3K4me3", "H3K27ac", "CTCF"];

/**
 * A cCRE's class across all biosamples and each assay's highest z-score, as SCREEN's "Cell Type
 * Agnostic Classification" table shows them, turned on its side to fit a narrow panel: one row
 * per value, labeled like the details above it. Without `classification`, it shows it loading.
 */
export function CcreAgnosticClassification({
  classification,
}: {
  classification?: CellTypeAgnosticClassification;
}) {
  const heading = useId();
  const known = classification && classOf.get(classification.ccreClass);
  const rows = classification?.maxZScores ?? assays.map((assay) => ({ assay, score: undefined }));
  return (
    <Stack component="section" aria-labelledby={heading} spacing={1.5}>
      <Typography id={heading} variant="subtitle2" component="h3">
        Cell Type Agnostic Classification
      </Typography>
      <Box
        component="table"
        aria-labelledby={heading}
        sx={{
          borderCollapse: "collapse",
          "& th, & td": { p: 0, pb: 0.5, typography: "body2", textAlign: "left" },
          "& tr:last-of-type > *": { pb: 0 },
          // As wide as the details' labels above, so the two line up.
          "& th": {
            width: "max(105px, 25%)",
            pr: 1,
            fontWeight: "normal",
            color: "text.secondary",
          },
          "& td": { fontVariantNumeric: "tabular-nums" },
        }}
      >
        <tbody>
          <tr>
            <th scope="row">Classification</th>
            <td>
              {classification ? (
                <Box
                  component="span"
                  sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}
                >
                  {known && <ColorDot color={known.color} size={10} />}
                  {known?.name ?? classification.ccreClass}
                </Box>
              ) : (
                <Skeleton width={120} />
              )}
            </td>
          </tr>
          {rows.map(({ assay, score }) => (
            <tr key={assay}>
              <th scope="row">{assay} max-Z</th>
              <td>
                {score === undefined ? (
                  <Skeleton width={48} />
                ) : score === null ? (
                  <Box component="span" sx={{ color: "text.secondary" }}>
                    No data
                  </Box>
                ) : (
                  score.toFixed(2)
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </Box>
    </Stack>
  );
}
