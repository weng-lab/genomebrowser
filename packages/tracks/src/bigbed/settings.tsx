import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { useRef, useState, type ReactNode } from "react";
import type { BedSchemaKey } from "../shared/bedSchemas";
import {
  TrackBaseSettings,
  TrackRowLayoutSettings,
  TrackSettingsFieldGrid,
  TrackSettingsFullRow,
  TrackSettingsLayout,
  TrackSettingsSection,
  TrackSettingsSelectField,
  TrackSourceUrlField,
  type TrackSettingsUrlCheck,
} from "../shared/settings";
import { checkBigBedFiles, standardPresets } from "./check";
import type { BigBedRow } from "./types";
import type { BigBedConfig } from "./schema";

/** The columns a track reads when its config names none. */
const defaultBedSchema = "bed9";

export function BigBedSettings(settings: TrackSettingsProps<BigBedConfig, BigBedRow>) {
  const bedSchema = settings.track.config.bedSchema ?? defaultBedSchema;
  return (
    <BigBedForm
      settings={settings}
      check={(url, options) => checkBigBedFiles({ url, bedSchema }, options)}
      columns={<BedColumnsField {...settings} />}
    />
  );
}

/** The settings of a track that draws a BigBed file's records in rows. */
export function BigBedForm<Row extends BigBedRow>({
  settings,
  check,
  columns,
}: {
  settings: TrackSettingsProps<BigBedConfig, Row>;
  check: TrackSettingsUrlCheck;
  /** The control for which columns the track reads, for a type that can read several. */
  columns?: ReactNode;
}) {
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackRowLayoutSettings {...settings} />
      </TrackBaseSettings>
      {settings.showSources !== false && (
        <TrackSettingsSection title="BigBed">
          <TrackSettingsFieldGrid>
            <TrackSettingsFullRow>
              <TrackSourceUrlField {...settings} check={check} />
            </TrackSettingsFullRow>
            {columns}
          </TrackSettingsFieldGrid>
        </TrackSettingsSection>
      )}
    </TrackSettingsLayout>
  );
}

type ColumnsAttempt = { from: BedSchemaKey; choice: BedSchemaKey; error?: string };

/** The BED columns to read, which change only once the file proves to have them. */
function BedColumnsField({
  track,
  updateTrack,
}: Pick<TrackSettingsProps<BigBedConfig, BigBedRow>, "track" | "updateTrack">) {
  const { url, bedSchema = defaultBedSchema } = track.config;
  const [attempt, setAttempt] = useState<ColumnsAttempt>();
  const controller = useRef<AbortController>(undefined);
  const current = attempt?.from === bedSchema ? attempt : undefined;
  const options = [...standardPresets].reverse();

  function choose(choice: BedSchemaKey) {
    controller.current?.abort();
    const { signal } = (controller.current = new AbortController());
    const from = bedSchema;
    const fail = (error: string) => setAttempt({ from, choice, error });
    setAttempt({ from, choice });
    checkBigBedFiles({ url, bedSchema: choice }, { signal }).then(
      () => {
        if (signal.aborted) return;
        const result = updateTrack({ config: { bedSchema: choice } });
        if (result.ok) setAttempt(undefined);
        else fail(result.error);
      },
      (error: unknown) => {
        if (!signal.aborted) fail(error instanceof Error ? error.message : String(error));
      },
    );
  }

  return (
    <TrackSettingsSelectField<BedSchemaKey>
      label="BED columns"
      disabled={track.source === "host"}
      // Until the file is read, the choice shows. One the file can't fill goes back.
      value={current && current.error === undefined ? current.choice : bedSchema}
      options={options.some((key) => key === bedSchema) ? options : [...options, bedSchema]}
      error={current?.error}
      onChange={choose}
    />
  );
}
