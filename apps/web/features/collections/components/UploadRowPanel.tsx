"use client";

import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { TrackMetadataEditor, metadataRows, type TrackMetadataRow } from "@weng-lab/genomebrowser";
import { useEffect, useMemo, useState } from "react";
import { Button } from "../../../shared/ui/Button";
import { SettingsPaneTheme } from "../../browser/components/SettingsPane";
import { SelectField } from "../../../shared/ui/SelectField";
import { TextField } from "../../../shared/ui/TextField";
import {
  headerBedPreset,
  referenceSequenceUrl,
  requestType,
  type RequestFile,
  type TrackRequest,
} from "../../browser/urlTracks";
import {
  bigBedPresetSchema,
  trackFileLabels,
  typeFiles,
  urlTrackTypeLabels,
  urlTrackTypeSchema,
  type BigBedPreset,
  type TrackFileName,
  type UrlTrackType,
} from "../../browser/urlTrackTypes";
import { findLibraryOnlyTrack } from "../libraryOnlyTracks";
import { invalidMetadata, rowStatus, rowType, type RowEdit, type UploadRow } from "../uploadRows";

type UploadRowPanelProps = {
  row: UploadRow;
  assembly: string;
  disabled: boolean;
  onEdit: (edit: RowEdit) => void;
  /** Takes the metadata editor's rows, whether or not they can all be stored yet. */
  onFields: (fields: TrackMetadataRow[]) => void;
  /** Checks the row's files again, as after a host's outage. */
  onRetry: () => void;
};

/**
 * Every setting of one track being added, below its row: its type, each file it reads by name,
 * BigBed's columns, and its metadata. A file whose check failed shows why under its field. Empty
 * fields leave the choice to the files or the type.
 */
export function UploadRowPanel({
  row,
  assembly,
  disabled,
  onEdit,
  onFields,
  onRetry,
}: UploadRowPanelProps) {
  const { request } = row;
  // The metadata as the editor's rows, until it's edited there.
  const stored = useMemo(() => metadataRows(request.metadata), [request.metadata]);
  const status = rowStatus(row, assembly);
  const type = rowType(row);
  const header = useHeaderPreset(request.url ?? "", assembly, type === "bigbed");
  const preset = request.bedSchema ?? (header === "reading" ? undefined : header);
  return (
    <Box
      sx={{
        px: 2,
        py: 1.5,
        display: "flex",
        flexDirection: "column",
        gap: 1.5,
        bgcolor: "action.hover",
        borderBottom: 1,
        borderColor: "divider",
      }}
    >
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" },
          gap: 1.5,
          alignItems: "start",
        }}
      >
        <TypeField request={request} disabled={disabled} onEdit={onEdit} />
        {type === "bigbed" ? (
          <SelectField<BigBedPreset | "">
            native
            label="BED columns"
            value={request.bedSchema ?? ""}
            disabled={disabled}
            emptyOption={headerChoice(header)}
            options={bigBedPresetSchema.options.map((value) => ({ value, label: value }))}
            onChange={(value) => onEdit({ bedSchema: value || undefined })}
          />
        ) : (
          <Box />
        )}
        <FileFields
          request={request}
          type={type}
          assembly={assembly}
          failed={status.kind === "error" ? status : undefined}
          disabled={disabled}
          onEdit={onEdit}
        />
      </Box>
      {type && (
        <Typography variant="body2" color="text.secondary">
          {colorEffect(type, preset)}
        </Typography>
      )}
      {/* In the settings pane's look, as a heading over its rows with room for their labels. */}
      <SettingsPaneTheme>
        <TrackMetadataEditor value={row.fields ?? stored} disabled={disabled} onChange={onFields} />
      </SettingsPaneTheme>
      {status.kind === "error" && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          {/* A failed file's field, or a metadata field, says why already. */}
          <Typography variant="body2" color="error" sx={{ flexGrow: 1 }}>
            {status.file === undefined && status.code !== invalidMetadata && status.message}
            {status.libraryTrack?.href && (
              <>
                {" "}
                <Link href={status.libraryTrack.href} target="_blank" rel="noopener noreferrer">
                  Open {status.libraryTrack.title} in Library
                </Link>
              </>
            )}
          </Typography>
          {row.check.state === "failed" && (
            <Button size="small" variant="secondary" disabled={disabled} onClick={onRetry}>
              Check again
            </Button>
          )}
        </Box>
      )}
    </Box>
  );
}

/** The track's type, or the choice the files make. */
function TypeField({
  request,
  disabled,
  onEdit,
}: {
  request: TrackRequest;
  disabled: boolean;
  onEdit: (edit: RowEdit) => void;
}) {
  const inferred = request.type === undefined ? requestType(request) : undefined;
  return (
    <SelectField
      native
      label="Type"
      value={request.type ?? ""}
      disabled={disabled}
      emptyOption={inferred ? `From the files: ${urlTrackTypeLabels[inferred]}` : "Choose a type"}
      options={urlTrackTypeSchema.options.map((value) => ({
        value,
        label: urlTrackTypeLabels[value],
      }))}
      onChange={(value) => onEdit({ type: value || undefined })}
    />
  );
}

/**
 * A field per file the track's type reads, by name, and any other file the track names, to clear,
 * as after its type changes. For a type not known yet, its main file and any it names. A field
 * whose file failed shows why under it.
 */
function FileFields({
  request,
  type,
  assembly,
  failed,
  disabled,
  onEdit,
}: {
  request: TrackRequest;
  type: UrlTrackType | undefined;
  assembly: string;
  failed: { message: string; file?: RequestFile } | undefined;
  disabled: boolean;
  onEdit: (edit: RowEdit) => void;
}) {
  const files = request.files ?? {};
  const names = [
    ...new Set([
      ...(type ? typeFiles[type].others : []),
      ...(Object.keys(files) as TrackFileName[]),
    ]),
  ];
  // MethylC has no main file, but one given shows, to clear.
  const hasMain = !type || typeFiles[type].main || request.url !== undefined;
  const problem = (file: RequestFile) => (failed?.file === file ? failed.message : undefined);
  return (
    <>
      {hasMain && (
        <Box sx={{ gridColumn: "1 / -1", display: "grid" }}>
          <FileField
            label="URL"
            url={request.url}
            disabled={disabled}
            problem={problem("url")}
            onChange={(url) => onEdit({ url })}
          />
        </Box>
      )}
      {names.map((name) => (
        <Box
          key={name}
          sx={{
            gridColumn: name === "index" || name === "twoBit" ? "1 / -1" : undefined,
            display: "grid",
          }}
        >
          <FileField
            label={`${trackFileLabels[name]} (${name})`}
            placeholder={filePlaceholder(name, type, assembly)}
            url={files[name]}
            disabled={disabled}
            problem={problem(name)}
            onChange={(url) => onEdit({ files: { ...files, [name]: url } })}
          />
        </Box>
      ))}
    </>
  );
}

/**
 * A file's URL, with why its check failed. The field keeps its own text, as typed, and only starts
 * from `url`: the grid renders a row's panel again a moment after an edit, and writing the older URL
 * back in between would move the cursor and lose what the browser can undo.
 */
function FileField({
  label,
  placeholder,
  url = "",
  disabled,
  problem,
  onChange,
}: {
  label: string;
  /** What leaving the field empty means, shown while it is. */
  placeholder?: string;
  url: string | undefined;
  disabled: boolean;
  problem: string | undefined;
  onChange: (url: string | undefined) => void;
}) {
  const [text, setText] = useState(url);
  return (
    <TextField
      size="small"
      label={label}
      placeholder={placeholder}
      value={text}
      disabled={disabled}
      error={problem !== undefined}
      helperText={problem}
      onChange={(event) => {
        setText(event.target.value);
        onChange(event.target.value.trim() || undefined);
      }}
      slotProps={placeholder === undefined ? undefined : { inputLabel: { shrink: true } }}
    />
  );
}

/** What an empty file field means for the type. */
function filePlaceholder(name: TrackFileName, type: UrlTrackType | undefined, assembly: string) {
  if (name === "index") return "The BAM URL with .bai added";
  if (name === "twoBit") {
    if (type === "bam") return "Optional: shows mismatches against the reference";
    return referenceSequenceUrl(assembly)
      ? `The ${assembly} reference from UCSC`
      : "Required: a 2bit file for the assembly";
  }
  return "Optional";
}

/**
 * The BED columns a BigBed file's header chooses, read from the file while `enabled`: "reading"
 * until the read ends, then undefined when the file can't be read. Waits for typing in the URL
 * field to pause, and drops a read once the URL changes.
 */
function useHeaderPreset(
  url: string,
  assembly: string,
  enabled: boolean,
): BigBedPreset | "reading" | undefined {
  const [read, setRead] = useState<{ url: string; preset?: BigBedPreset }>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const { signal } = controller;
      headerBedPreset(url, { assembly, findTrack: findLibraryOnlyTrack, signal }).then(
        (preset) => setRead({ url, preset }),
        () => {
          if (!signal.aborted) setRead({ url });
        },
      );
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, assembly, enabled]);
  if (!enabled) return undefined;
  return read?.url === url ? read.preset : "reading";
}

function headerChoice(header: BigBedPreset | "reading" | undefined) {
  if (header === "reading") return "Reading the file's header…";
  return header ? `From the file's header: ${header}` : "From the file's header";
}

const marginOnly = "so its color shows only in the strip at the track's left edge";

/** What a track's color changes, for its type and, for BigBed, the columns it reads. */
function colorEffect(type: UrlTrackType, preset: BigBedPreset | undefined) {
  switch (type) {
    case "bigwig":
    case "dynseq":
      return "The color fills the signal.";
    case "gene":
      return "The color fills genes and transcripts. MANE Select transcripts keep their own color.";
    case "ccre-bigbed":
      return `cCREs keep their class colors, ${marginOnly}.`;
    case "bam":
      return `Reads keep their strand colors, ${marginOnly}.`;
    case "methylc":
      return "Each channel draws in a color of its own, which the Color column sets.";
    case "bigbed":
      if (preset === "bed9")
        return `Features keep the file's colors (itemRgb), ${marginOnly}. Choose bed6 columns to color them with it.`;
      if (preset) return "The color fills every feature.";
      return "The color fills every feature, unless the file has colors of its own (bed9).";
  }
}
