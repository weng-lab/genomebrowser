import { useMemo } from "react";
import Stack from "@mui/material/Stack";
import { StatusMessage } from "../../../shared/ui/StatusMessage";
import {
  cellTypeAgnosticClassification,
  ccreZScoresQuery,
  coreCollectionClasses,
  type CcreZScoresReply,
} from "../ccreActivity";
import { useScreenQuery } from "../screenQuery";
import { CcreAgnosticClassification } from "./CcreAgnosticClassification";
import { CcreClassProportions } from "./CcreClassProportions";

/**
 * How SCREEN classifies a cCRE, as the top of its page shows it: its class across all biosamples
 * over how the Core Collection's biosamples split between classes, from one SCREEN lookup.
 * Signed-out users are asked to sign in, and it shows nothing where the app has no key for SCREEN.
 */
export function CcreScreenClassification({
  assembly,
  accession,
}: {
  /** SCREEN's name for the assembly, such as `GRCh38`. */
  assembly: string;
  accession: string;
}) {
  const lookup = useScreenQuery<CcreZScoresReply>(ccreZScoresQuery, { assembly, accession });
  const reply = lookup.status === "loaded" ? lookup.data : undefined;
  const classification = useMemo(() => reply && cellTypeAgnosticClassification(reply), [reply]);
  const counts = useMemo(() => reply && coreCollectionClasses(reply), [reply]);
  switch (lookup.status) {
    // Without SCREEN's key, the app shows nothing from SCREEN rather than an error to fix.
    case "unavailable":
      return null;
    case "signed-out":
      return <StatusMessage message="Sign in to see how SCREEN classifies this cCRE." />;
    case "failed":
      return <StatusMessage tone="error" message="SCREEN's classifications could not be loaded." />;
    case "loaded":
      if (!classification) {
        return <StatusMessage message="SCREEN has no classifications for this cCRE." />;
      }
    // A known cCRE shows as it does while loading, with its values in place.
    // falls through
    case "loading":
      return (
        <Stack spacing={3}>
          <CcreAgnosticClassification classification={classification} />
          <CcreClassProportions counts={counts} />
        </Stack>
      );
  }
}
