"use client";

import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import {
  TrackMetadataEditor,
  metadataFromRows,
  metadataRows,
  type TrackMetadata,
  type TrackMetadataRow,
} from "@weng-lab/genomebrowser";
import { useEffect, useState } from "react";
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
import { rowStatus, rowType, type RowEdit, type UploadRow } from "../uploadRows";

type UploadRowPanelProps = {
  row: UploadRow;
  assembly: string;
  disabled: boolean;
  onEdit: (edit: RowEdit) => void;
  /** Checks the row's files again, as after a host's outage. */
  onRetry: () => void;
};

/**
 * Every setting of one track being added, below its row: its type, each file it reads by name,
 * BigBed's columns, and its metadata. A file whose check failed shows why under its field. Empty
 * fields leave the choice to the files or the type.
 */
export function UploadRowPanel({ row, assembly, disabled, onEdit, onRetry }: UploadRowPanelProps) {
  const { request } = row;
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
      <MetadataFields
        metadata={request.metadata ?? {}}
        disabled={disabled}
        onChange={(metadata) => onEdit({ metadata })}
      />
      {status.kind === "error" && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          {/* A failed file's field says why already. */}
          <Typography variant="body2" color="error" sx={{ flexGrow: 1 }}>
            {status.file === undefined && status.message}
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
 * A field per file the track's type reads, by name, or for a type not known yet, its main file
 * and any it names. A field whose file failed shows why under it.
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
  const names: readonly TrackFileName[] = type
    ? typeFiles[type].others
    : (Object.keys(files) as TrackFileName[]);
  // MethylC has no main file, but one given shows, to clear.
  const hasMain = !type || typeFiles[type].main || request.url !== undefined;
  const problem = (file: RequestFile) => (failed?.file === file ? failed.message : undefined);
  return (
    <>
      {hasMain && (
        <Box sx={{ gridColumn: "1 / -1", display: "grid" }}>
          <TextField
            size="small"
            label="URL"
            value={request.url ?? ""}
            disabled={disabled}
            error={problem("url") !== undefined}
            helperText={problem("url")}
            onChange={(event) => onEdit({ url: event.target.value.trim() || undefined })}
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
          <TextField
            size="small"
            label={`${trackFileLabels[name]} (${name})`}
            placeholder={filePlaceholder(name, type, assembly)}
            value={files[name] ?? ""}
            disabled={disabled}
            error={problem(name) !== undefined}
            helperText={problem(name)}
            onChange={(event) =>
              onEdit({ files: { ...files, [name]: event.target.value.trim() || undefined } })
            }
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Box>
      ))}
    </>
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
 * The metadata editor, kept in step with the track's metadata: typing keeps its rows, even ones
 * not finished, and a change made elsewhere, such as in a cell, starts it over from the metadata.
 */
function MetadataFields({
  metadata,
  disabled,
  onChange,
}: {
  metadata: TrackMetadata;
  disabled: boolean;
  /** Fields to set, and those removed as undefined. */
  onChange: (fields: Record<string, TrackMetadata[string] | undefined>) => void;
}) {
  const [editing, setEditing] = useState(() => ({
    source: metadata,
    rows: metadataRows(metadata),
  }));
  if (!sameMetadata(editing.source, metadata))
    setEditing({ source: metadata, rows: metadataRows(metadata) });
  const change = (rows: TrackMetadataRow[]) => {
    const result = metadataFromRows(rows);
    if (!result.ok) {
      setEditing({ source: editing.source, rows });
      return;
    }
    setEditing({ source: result.metadata, rows });
    const removed = Object.keys(metadata).filter((name) => !Object.hasOwn(result.metadata, name));
    onChange({
      ...Object.fromEntries(removed.map((name) => [name, undefined])),
      ...result.metadata,
    });
  };
  // In the settings pane's look, as a heading over its rows with room for their labels.
  return (
    <SettingsPaneTheme>
      <TrackMetadataEditor value={editing.rows} disabled={disabled} onChange={change} />
    </SettingsPaneTheme>
  );
}

function sameMetadata(a: TrackMetadata, b: TrackMetadata) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.is(a[key], b[key]));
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
