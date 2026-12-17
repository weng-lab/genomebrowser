import { useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import SvgIcon from "@mui/material/SvgIcon";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { TrackSettingsSection } from "../settings/TrackSettingsSection";
import { useIsInteractionBlocked } from "../state/browserContextState";
import { useTrackDownload } from "./useTrackDownload";

export function TrackDownloadControls({ trackId }: { trackId: string }) {
  const trackDownload = useTrackDownload(trackId);
  const { isDownloading, error, rulerTrackId } = trackDownload;
  const [includedRulerId, setIncludedRulerId] = useState<string | null>(null);
  const isInteractionBlocked = useIsInteractionBlocked();
  const disabled = isDownloading || isInteractionBlocked;
  const hasRuler = rulerTrackId !== null;
  const isRuler = rulerTrackId === trackId;
  const includeRuler = hasRuler && !isRuler && includedRulerId === rulerTrackId;

  return (
    <TrackSettingsSection title="Download image" aria-label="Download track">
      <Stack spacing={1}>
        <Stack
          direction="row"
          useFlexGap
          sx={{ flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1 }}
        >
          <FormControlLabel
            label="Include ruler"
            sx={{ m: 0 }}
            control={
              <Checkbox
                size="small"
                checked={includeRuler}
                disabled={disabled || !hasRuler || isRuler}
                onChange={(_, checked) => setIncludedRulerId(checked ? rulerTrackId : null)}
              />
            }
          />
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              size="small"
              disabled={disabled}
              startIcon={<DownloadIcon />}
              aria-label="Download track as SVG"
              onClick={() => void trackDownload.download("svg", { includeRuler })}
            >
              SVG
            </Button>
            <Button
              variant="outlined"
              size="small"
              disabled={disabled}
              startIcon={<DownloadIcon />}
              aria-label="Download track as PNG"
              onClick={() => void trackDownload.download("png", { includeRuler })}
            >
              PNG
            </Button>
          </Stack>
        </Stack>
        {!hasRuler && (
          <Typography variant="caption" color="text.secondary">
            Add a ruler track to include it in the image.
          </Typography>
        )}
        {isRuler && (
          <Typography variant="caption" color="text.secondary">
            This image already contains the ruler.
          </Typography>
        )}
        {isDownloading && (
          <Typography component="output" variant="caption" color="text.secondary">
            Preparing image…
          </Typography>
        )}
        {error && (
          <Alert severity="error" sx={{ py: 0 }}>
            {error}
          </Alert>
        )}
      </Stack>
    </TrackSettingsSection>
  );
}

function DownloadIcon() {
  return (
    <SvgIcon>
      <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v3h14v-3H5z" />
    </SvgIcon>
  );
}
