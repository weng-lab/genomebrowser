import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import Checkbox from "@mui/material/Checkbox";
import FormGroup from "@mui/material/FormGroup";
import FormLabel from "@mui/material/FormLabel";
import InputAdornment from "@mui/material/InputAdornment";
import LinearProgress from "@mui/material/LinearProgress";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import DownloadIcon from "@mui/icons-material/Download";
import { useBrowserDownload } from "@weng-lab/genomebrowser";
import type { BrowserStoreInstance, TrackImageFormat } from "@weng-lab/genomebrowser";

/** What an image includes and how it is saved, which a host can keep between downloads. */
export type DownloadImageChoices = {
  format: TrackImageFormat;
  /** PNG resolution, as a multiple of the browser's size. */
  scale: 1 | 2 | 3;
  includeTitles: boolean;
  includeRuler: boolean;
};

const defaultDownloadImageChoices: DownloadImageChoices = {
  format: "svg",
  scale: 2,
  includeTitles: true,
  includeRuler: true,
};

export type DownloadImageFormProps = {
  browserStore: BrowserStoreInstance;
  /** The same ref passed to the GenomeBrowser's `svgRef`. */
  svgRef: RefObject<SVGSVGElement | null>;
  /** The choices the form starts with, read on mount, such as the last ones used. */
  defaultChoices?: DownloadImageChoices;
  /** Called with the choices whenever one changes, so the host can offer them again later. */
  onChoicesChange?: (choices: DownloadImageChoices) => void;
  /** Called after the browser starts downloading an image. */
  onDownloaded?: () => void;
  /** Adds a Cancel button, which calls it. */
  onCancel?: () => void;
  /**
   * Set while the host is closing the form but still shows it, such as during a dialog's
   * closing animation. A download that has not started yet is abandoned. Unmounting the form
   * abandons it too.
   */
  closing?: boolean;
};

const formats: { value: TrackImageFormat; label: string; description: string }[] = [
  { value: "svg", label: "SVG", description: "Vector image for publications and editing" },
  { value: "png", label: "PNG", description: "Raster image for slides and documents" },
];

const contentOptions: {
  key: "includeTitles" | "includeRuler";
  label: string;
  description: string;
}[] = [
  { key: "includeTitles", label: "Track titles", description: "Name above each track" },
  { key: "includeRuler", label: "Ruler", description: "Coordinate ruler tracks" },
];

const scales: { value: DownloadImageChoices["scale"]; label: string; description: string }[] = [
  { value: 1, label: "1×", description: "Screen" },
  { value: 2, label: "2×", description: "High resolution" },
  { value: 3, label: "3×", description: "Print" },
];

/**
 * Choose a format, resolution, and contents, then download every track of the browser as one
 * image. `DownloadImageDialog` shows it in a dialog; a host can also show it in its own panel.
 */
export function DownloadImageForm(props: DownloadImageFormProps) {
  return <DownloadImageFormParts {...props} />;
}

/** Places the form's fields and its button row, which `DownloadImageForm` stacks. */
export type FormLayout = (parts: { fields: ReactNode; actions: ReactNode }) => ReactNode;

const stackLayout: FormLayout = ({ fields, actions }) => (
  <Stack spacing={2}>
    {fields}
    {actions}
  </Stack>
);

/**
 * `DownloadImageForm` with its parts placed by `layout`, so `DownloadImageDialog` can keep its
 * buttons in the dialog's actions, below the scrolling content. Not exported from the package.
 */
export function DownloadImageFormParts({
  browserStore,
  svgRef,
  defaultChoices = defaultDownloadImageChoices,
  onChoicesChange,
  onDownloaded,
  onCancel,
  closing = false,
  layout = stackLayout,
}: DownloadImageFormProps & { layout?: FormLayout }) {
  const useBrowserStore = browserStore;
  const isLoading = useBrowserStore((state) => state.isLoading);
  const browserDownload = useBrowserDownload(browserStore, svgRef);
  const { isDownloading, error, defaultFilename } = browserDownload;
  const [choices, setChoices] = useState(defaultChoices);
  const { format, scale } = choices;
  // A typed name belongs to one export, so it starts empty and clears after a download.
  const [filename, setFilename] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  // The format of the last image downloaded, confirmed until the next download starts or the
  // choices, file name, or region change, so it never seems to describe another image.
  const [downloaded, setDownloaded] = useState<TrackImageFormat>();
  const live = useRef(!closing);
  const isBusy = isStarting || isDownloading;
  const unavailable = isBusy || isLoading;
  const formatLabelId = useId();
  const resolutionLabelId = useId();

  useEffect(() => {
    live.current = !closing;
    return () => {
      live.current = false;
    };
  }, [closing]);

  // Moving the browser changes the image too. Subscribing only while the confirmation shows
  // keeps the form from rendering as the browser moves.
  useEffect(() => {
    if (!downloaded) {
      return;
    }
    return browserStore.subscribe((state, previous) => {
      if (state.region !== previous.region) {
        setDownloaded(undefined);
      }
    });
  }, [browserStore, downloaded]);

  const change = (patch: Partial<DownloadImageChoices>) => {
    const next = { ...choices, ...patch };
    setChoices(next);
    setDownloaded(undefined);
    onChoicesChange?.(next);
  };

  const handleDownload = async () => {
    if (unavailable) {
      return;
    }
    // The confirmation only describes the region the image was started from, and the region
    // subscription above only runs while a confirmation shows.
    const region = browserStore.getState().region;
    setIsStarting(true);
    setDownloaded(undefined);
    // Capturing a large browser blocks the page, so show progress before it starts.
    await nextPaint();
    if (!live.current) {
      return;
    }
    const { includeTitles, includeRuler } = choices;
    const options = { includeTitles, includeRuler, filename };
    // The guard below checks whether the form closed during the download.
    // react-doctor-disable-next-line react-doctor/async-defer-await
    const saved = await browserDownload.download(
      format,
      format === "png" ? { ...options, scale } : options,
    );
    if (!live.current) {
      return;
    }
    setIsStarting(false);
    if (!saved) {
      return;
    }
    setFilename("");
    if (browserStore.getState().region === region) {
      setDownloaded(format);
    }
    onDownloaded?.();
  };

  const fields = (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        Includes every track and highlight in the current region.
      </Typography>
      <TextField
        label="File name"
        size="small"
        fullWidth
        disabled={isBusy}
        value={filename}
        placeholder={defaultFilename}
        onChange={(event) => {
          setFilename(event.target.value);
          setDownloaded(undefined);
        }}
        slotProps={{
          inputLabel: { shrink: true },
          input: {
            endAdornment: <InputAdornment position="end">.{format}</InputAdornment>,
          },
        }}
      />
      <FormControl disabled={isBusy}>
        <FormLabel id={formatLabelId}>Format</FormLabel>
        <RadioGroup
          aria-labelledby={formatLabelId}
          value={format}
          onChange={(event) => change({ format: event.target.value as TrackImageFormat })}
        >
          {formats.map((option) => (
            <FormControlLabel
              key={option.value}
              value={option.value}
              control={<Radio size="small" />}
              label={<OptionLabel label={option.label} description={option.description} />}
            />
          ))}
        </RadioGroup>
      </FormControl>
      {format === "png" && (
        <FormControl disabled={isBusy}>
          <FormLabel id={resolutionLabelId}>Resolution</FormLabel>
          <RadioGroup
            row
            aria-labelledby={resolutionLabelId}
            value={scale}
            onChange={(event) =>
              change({ scale: Number(event.target.value) as DownloadImageChoices["scale"] })
            }
          >
            {scales.map((option) => (
              <FormControlLabel
                key={option.value}
                value={option.value}
                control={<Radio size="small" />}
                label={<OptionLabel label={option.label} description={option.description} />}
              />
            ))}
          </RadioGroup>
          <Typography variant="caption" color="text.secondary">
            Very tall browsers may exceed PNG size limits. Choose SVG for those.
          </Typography>
        </FormControl>
      )}
      <FormControl component="fieldset" disabled={isBusy}>
        <FormLabel component="legend">Include</FormLabel>
        <FormGroup>
          {contentOptions.map((option) => (
            <FormControlLabel
              key={option.key}
              control={
                <Checkbox
                  size="small"
                  checked={choices[option.key]}
                  onChange={(event) => change({ [option.key]: event.target.checked })}
                />
              }
              label={<OptionLabel label={option.label} description={option.description} />}
            />
          ))}
        </FormGroup>
      </FormControl>
      {isLoading && !isBusy && (
        <Typography variant="caption" color="text.secondary">
          Waiting for tracks to finish loading…
        </Typography>
      )}
      {isBusy && (
        <Stack spacing={0.5}>
          <Typography variant="caption" color="text.secondary" aria-hidden>
            Preparing image…
          </Typography>
          <LinearProgress aria-label="Preparing image" />
        </Stack>
      )}
      {downloaded && !isBusy && (
        <Typography variant="caption" color="text.secondary" aria-hidden>
          Downloaded {downloaded.toUpperCase()} image.
        </Typography>
      )}
      {/* One status that stays mounted and only changes its text, since many screen readers
          announce only changes to a live region already on the page. */}
      <Box component="output" sx={visuallyHiddenSx}>
        {isBusy
          ? "Preparing image…"
          : downloaded
            ? `Downloaded ${downloaded.toUpperCase()} image.`
            : ""}
      </Box>
      {error && !isBusy && (
        <Alert severity="error" sx={{ py: 0 }}>
          {error}
        </Alert>
      )}
    </Stack>
  );
  const actions = (
    <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
      {onCancel && <Button onClick={onCancel}>Cancel</Button>}
      {/* Unavailable rather than disabled, so the button keeps focus while the image is
          prepared instead of dropping it to the page body. */}
      <Button
        variant="contained"
        startIcon={<DownloadIcon />}
        aria-disabled={unavailable}
        className={unavailable ? "Mui-disabled" : undefined}
        onClick={() => void handleDownload()}
      >
        Download {format.toUpperCase()}
      </Button>
    </Stack>
  );
  return <>{layout({ fields, actions })}</>;
}

const visuallyHiddenSx = {
  position: "absolute",
  width: "1px",
  height: "1px",
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
} as const;

function OptionLabel({ label, description }: { label: string; description: string }) {
  return (
    <Typography variant="body2" component="span">
      {label}{" "}
      <Typography variant="caption" component="span" color="text.secondary">
        {description}
      </Typography>
    </Typography>
  );
}

// Resolve after the browser has painted pending updates.
function nextPaint() {
  return new Promise<void>((resolve) => {
    const next = () => setTimeout(resolve, 0);
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(next);
    } else {
      next();
    }
  });
}
