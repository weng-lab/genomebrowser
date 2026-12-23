import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { usePendingSetting, type TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  TrackBaseSettings,
  TrackRowLayoutSettings,
  TrackSettingsFieldGrid,
  TrackSettingsFieldRow,
  TrackSettingsLayout,
  TrackSettingsNumberField,
  TrackSettingsSection,
  TrackSettingsTextField,
  TrackSettingsUrlField,
  type TrackSettingsUrlCheck,
  useDropUrl,
  useSettingsEditor,
} from "../shared/settings";
import { useState, type ReactNode } from "react";
import type { BulkBedRect } from "./types";
import { checkBigBedFiles } from "../bigbed/check";
import type { BulkBedConfig, BulkBedDataset } from "./schema";

type DatasetField = keyof BulkBedDataset;

type DatasetRow = {
  key: number;
  values: BulkBedDataset;
};

type BulkBedSettingsProps = TrackSettingsProps<BulkBedConfig, BulkBedRect>;
type DatasetEditorState = { rows: DatasetRow[]; nextKey: number };

export function BulkBedSettings(settings: BulkBedSettingsProps) {
  const { track, updateTrack } = settings;
  const bedSchema = track.config.bedSchema ?? "bed9";
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackRowLayoutSettings {...settings} />
      </TrackBaseSettings>
      <GapSettings gap={track.config.gap} updateTrack={updateTrack} />
      {settings.showSources !== false && (
        <BulkBedDatasetsEditor
          check={(url, options) => checkBigBedFiles({ url, bedSchema }, options)}
          datasets={track.config.datasets}
          disableUrls={track.source === "host"}
          key={track.base.id}
          updateTrack={updateTrack}
        />
      )}
    </TrackSettingsLayout>
  );
}

function GapSettings({
  gap,
  updateTrack,
}: {
  gap: number | undefined;
  updateTrack: BulkBedSettingsProps["updateTrack"];
}) {
  return (
    <TrackSettingsSection title="BulkBed">
      <TrackSettingsFieldGrid>
        <TrackSettingsNumberField
          label="Gap"
          min={0}
          step="any"
          value={gap ?? 0}
          validate={(value) => (value >= 0 ? undefined : "Enter a non-negative number.")}
          onCommit={(value) => updateTrack({ config: { gap: value } })}
        />
      </TrackSettingsFieldGrid>
    </TrackSettingsSection>
  );
}

function BulkBedDatasetsEditor({
  check,
  datasets,
  disableUrls,
  updateTrack,
}: {
  check: TrackSettingsUrlCheck;
  datasets: BulkBedDataset[];
  disableUrls: boolean;
  updateTrack: BulkBedSettingsProps["updateTrack"];
}) {
  const editor = useSettingsEditor(datasets, reconcileDatasetRows);
  const [topologyError, setTopologyError] = useState<string>();
  // The dataset being added, if one is, is kept with its URL for when the form is back.
  const newName = usePendingSetting<string>(newNameField);
  const [adding, setAdding] = useState(() => newName.get() !== undefined);
  const dropNewUrl = useDropUrl(newUrlField);
  const cannotRemove = editor.value.rows.length === 1;

  const commit = (next: DatasetEditorState) => {
    const result = updateTrack({ config: { datasets: next.rows.map((row) => row.values) } });
    if (result.ok) editor.accept(next);
    return result;
  };

  const updateField = (key: number, field: DatasetField, value: string) => {
    const { rows, nextKey } = editor.read();
    return commit({
      nextKey,
      rows: rows.map((row) =>
        row.key === key ? { key, values: { ...row.values, [field]: value } } : row,
      ),
    });
  };

  const startAdding = () => {
    newName.set(`Dataset ${editor.value.rows.length + 1}`);
    setAdding(true);
  };

  const stopAdding = () => {
    newName.set(undefined);
    setAdding(false);
  };

  const addDataset = (values: BulkBedDataset) => {
    const { rows, nextKey } = editor.read();
    const result = commit({ rows: [...rows, { key: nextKey, values }], nextKey: nextKey + 1 });
    if (result.ok) stopAdding();
    return result;
  };

  const removeDataset = (key: number) => {
    const { rows, nextKey } = editor.read();
    if (rows.length <= 1 || !rows.some((row) => row.key === key)) return;
    const result = commit({ rows: rows.filter((row) => row.key !== key), nextKey });
    setTopologyError(result.ok ? undefined : result.error);
  };

  return (
    <>
      {topologyError ? <Alert severity="error">{topologyError}</Alert> : null}

      <TrackSettingsSection title="Datasets">
        <Box sx={{ display: "grid", gap: 1.5, minWidth: 0 }}>
          {editor.value.rows.map((dataset, index) => (
            <DatasetBox
              key={dataset.key}
              label={`Dataset ${index + 1}`}
              onRemove={cannotRemove ? undefined : () => removeDataset(dataset.key)}
            >
              {cannotRemove ? (
                <Typography color="text.secondary" variant="caption">
                  At least one dataset is required.
                </Typography>
              ) : null}

              <TrackSettingsFieldRow>
                <TrackSettingsTextField
                  label="Name"
                  required
                  value={dataset.values.name}
                  validate={validateName}
                  onCommit={(value) => updateField(dataset.key, "name", value)}
                />
                <TrackSettingsUrlField
                  check={check}
                  label="URL"
                  name={`Dataset ${dataset.key} URL`}
                  disabled={disableUrls}
                  required
                  value={dataset.values.url}
                  onCommit={(value) => updateField(dataset.key, "url", value)}
                />
              </TrackSettingsFieldRow>
            </DatasetBox>
          ))}

          {adding ? (
            <NewDataset
              check={check}
              position={editor.value.rows.length + 1}
              onAdd={addDataset}
              onCancel={() => {
                dropNewUrl();
                stopAdding();
              }}
            />
          ) : (
            <Button
              disabled={disableUrls}
              size="small"
              sx={{ justifySelf: "start", textTransform: "none" }}
              type="button"
              variant="contained"
              onClick={startAdding}
            >
              Add dataset
            </Button>
          )}
        </Box>
      </TrackSettingsSection>
    </>
  );
}

const validateName = (value: string) => (value.trim() === "" ? "Enter a dataset name." : undefined);

/** One dataset's fields, with a button to remove it, disabled for the last one. */
function DatasetBox({
  label,
  removeLabel = "Remove",
  onRemove,
  children,
}: {
  label: string;
  removeLabel?: string;
  onRemove: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <Box
      aria-label={label}
      component="section"
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: 1,
        display: "grid",
        gap: 1.5,
        minWidth: 0,
        p: 1.5,
      }}
    >
      <Box
        sx={{
          alignItems: "center",
          display: "flex",
          flexWrap: "wrap",
          gap: 1,
          justifyContent: "space-between",
          minWidth: 0,
        }}
      >
        <Typography component="h3" variant="subtitle2">
          {label}
        </Typography>
        <Button
          aria-label={`${removeLabel} ${label.toLowerCase()}`}
          color="error"
          disabled={!onRemove}
          size="small"
          sx={{ textTransform: "none" }}
          type="button"
          variant="outlined"
          onClick={onRemove}
        >
          {removeLabel}
        </Button>
      </Box>
      {children}
    </Box>
  );
}

const newNameField = "New dataset name";
const newUrlField = "New dataset URL";

/** A dataset to add, which the track takes once its file passes the check. */
function NewDataset({
  check,
  position,
  onAdd,
  onCancel,
}: {
  check: TrackSettingsUrlCheck;
  position: number;
  onAdd: (dataset: BulkBedDataset) => ReturnType<BulkBedSettingsProps["updateTrack"]>;
  onCancel: () => void;
}) {
  const kept = usePendingSetting<string>(newNameField);
  const [name, setName] = useState(() => kept.get() ?? `Dataset ${position}`);
  return (
    <DatasetBox label={`Dataset ${position}`} removeLabel="Cancel" onRemove={onCancel}>
      <TrackSettingsFieldRow>
        <TrackSettingsTextField
          label="Name"
          required
          value={name}
          validate={validateName}
          onCommit={(value) => {
            setName(value);
            kept.set(value);
            return { ok: true };
          }}
        />
        <TrackSettingsUrlField
          check={check}
          label="URL"
          name={newUrlField}
          required
          value=""
          onCommit={(url) => onAdd({ name, url })}
        />
      </TrackSettingsFieldRow>
    </DatasetBox>
  );
}

/** Keep each dataset's draft fields mounted across host updates and reordering. */
function reconcileDatasetRows(
  datasets: BulkBedDataset[],
  previous?: DatasetEditorState,
): DatasetEditorState {
  const matches = matchDatasetRows(previous?.rows ?? [], datasets);
  let nextKey = previous?.nextKey ?? 0;
  const rows = datasets.map((values, index) => ({
    key: matches[index]?.key ?? nextKey++,
    values,
  }));
  return { rows, nextKey };
}

function matchDatasetRows(rows: DatasetRow[], datasets: BulkBedDataset[]) {
  const unusedRows = new Set(rows);

  return datasets.map((dataset, index) => {
    const exactMatch = rows.find(
      (row) => unusedRows.has(row) && datasetsAreEqual(row.values, dataset),
    );
    if (exactMatch !== undefined) {
      unusedRows.delete(exactMatch);
      return exactMatch;
    }

    const sameIndexRow = rows[index];
    if (sameIndexRow !== undefined && unusedRows.has(sameIndexRow)) {
      unusedRows.delete(sameIndexRow);
      return sameIndexRow;
    }

    const firstUnusedRow = Array.from(unusedRows)[0];
    if (firstUnusedRow !== undefined) unusedRows.delete(firstUnusedRow);
    return firstUnusedRow;
  });
}

function datasetsAreEqual(left: BulkBedDataset, right: BulkBedDataset) {
  return left.name === right.name && left.url === right.url;
}
