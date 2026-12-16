import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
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
  useSettingsEditor,
} from "../shared/settings";
import { useState } from "react";
import type { BulkBedRect } from "./types";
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
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackRowLayoutSettings {...settings} />
      </TrackBaseSettings>
      <GapSettings gap={track.config.gap} updateTrack={updateTrack} />
      <BulkBedDatasetsEditor
        datasets={track.config.datasets}
        disableUrls={track.source === "host"}
        key={track.base.id}
        updateTrack={updateTrack}
      />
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
  datasets,
  disableUrls,
  updateTrack,
}: {
  datasets: BulkBedDataset[];
  disableUrls: boolean;
  updateTrack: BulkBedSettingsProps["updateTrack"];
}) {
  const editor = useSettingsEditor(datasets, reconcileDatasetRows);
  const [topologyError, setTopologyError] = useState<string>();
  const cannotRemove = editor.value.rows.length === 1;

  const commit = (next: DatasetEditorState) => {
    const result = updateTrack({ config: { datasets: next.rows.map((row) => row.values) } });
    if (result.ok) {
      editor.accept(next);
    }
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

  const addDataset = () => {
    const { rows, nextKey } = editor.read();
    const values = { name: `Dataset ${rows.length + 1}`, url: "YOUR_URL_HERE" };
    const result = commit({ rows: [...rows, { key: nextKey, values }], nextKey: nextKey + 1 });
    setTopologyError(result.ok ? undefined : result.error);
  };

  const removeDataset = (key: number) => {
    const { rows, nextKey } = editor.read();
    if (rows.length <= 1 || !rows.some((row) => row.key === key)) {
      return;
    }
    const result = commit({ rows: rows.filter((row) => row.key !== key), nextKey });
    setTopologyError(result.ok ? undefined : result.error);
  };

  return (
    <>
      {topologyError ? <Alert severity="error">{topologyError}</Alert> : null}

      <TrackSettingsSection title="Datasets">
        <Box sx={{ display: "grid", gap: 1.5, minWidth: 0 }}>
          {editor.value.rows.map((dataset, index) => (
            <Box
              key={dataset.key}
              aria-label={`Dataset ${index + 1}`}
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
                  Dataset {index + 1}
                </Typography>
                <Button
                  aria-label={`Remove dataset ${index + 1}`}
                  color="error"
                  disabled={cannotRemove}
                  size="small"
                  sx={{ textTransform: "none" }}
                  type="button"
                  variant="outlined"
                  onClick={() => removeDataset(dataset.key)}
                >
                  Remove
                </Button>
              </Box>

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
                  validate={(value) => (value.trim() === "" ? "Enter a dataset name." : undefined)}
                  onCommit={(value) => updateField(dataset.key, "name", value)}
                />
                <TrackSettingsUrlField
                  label="URL"
                  placeholder="YOUR_URL_HERE"
                  disabled={disableUrls}
                  required
                  value={dataset.values.url}
                  onCommit={(value) => updateField(dataset.key, "url", value)}
                />
              </TrackSettingsFieldRow>
            </Box>
          ))}

          <Button
            size="small"
            sx={{ justifySelf: "start", textTransform: "none" }}
            type="button"
            variant="contained"
            onClick={addDataset}
          >
            Add dataset
          </Button>
        </Box>
      </TrackSettingsSection>
    </>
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
    if (firstUnusedRow !== undefined) {
      unusedRows.delete(firstUnusedRow);
    }
    return firstUnusedRow;
  });
}

function datasetsAreEqual(left: BulkBedDataset, right: BulkBedDataset) {
  return left.name === right.name && left.url === right.url;
}
