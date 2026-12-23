import type { MutationFailure } from "../mutation";
import type { ComponentType } from "react";
import type { z } from "zod";
import type { trackBaseSchema, trackMetadataSchema } from "./schemas";
import type { AssemblyDefinition } from "../genome/assembly";
import type { GenomicRegion } from "../genome/region";

export type TrackBase = z.output<typeof trackBaseSchema>;
export type TrackBaseInput<Display extends string = string> = z.input<
  TrackCreateInputSchema<z.ZodObject, Display>
>["base"];

export type TrackSource = "host" | "user";

/**
 * Descriptive fields for one track, such as assay, cell type, or a user's tag. Values are
 * scalars so every field can be sorted. Fetchers and renderers don't receive metadata, so
 * changing it never reloads or redraws a track.
 */
export type TrackMetadata = z.output<typeof trackMetadataSchema>;

/**
 * The track an interaction callback or tooltip belongs to. `metadata` is read when the
 * callback or tooltip runs, so it includes edits made after the track was drawn.
 */
export type TrackRuntimeContext<Config = unknown> = Readonly<{
  type: string;
  base: Readonly<TrackBase>;
  config: Config extends object ? Readonly<Config> : Config;
  metadata: Readonly<TrackMetadata>;
}>;

export type TrackInteractionCallback<InteractionItem, Config = unknown> = (
  item: InteractionItem,
  context: TrackRuntimeContext<Config>,
) => void;

export type TrackInteraction<InteractionItem = unknown, Config = unknown> = {
  onClick?: TrackInteractionCallback<InteractionItem, Config>;
  onHover?: TrackInteractionCallback<InteractionItem, Config>;
  onLeave?: TrackInteractionCallback<InteractionItem, Config>;
};

export type TrackRendererInteraction<InteractionItem> = {
  onClick?: (item: InteractionItem) => void;
  onHover?: (item: InteractionItem) => void;
  onLeave?: (item: InteractionItem) => void;
};

export type AnyTrackInteraction = TrackInteraction<never, never>;

export type TrackCreateInput<ConfigInput, Display extends string = string> = {
  base: TrackBaseInput<Display>;
  source?: TrackSource;
  config: ConfigInput;
  metadata?: TrackMetadata;
};

export type TrackInstance<Config, InteractionItem = unknown> = {
  type: string;
  base: TrackBase;
  config: Config;
  source: TrackSource;
  metadata?: TrackMetadata;
  interaction?: TrackInteraction<InteractionItem, Config>;
};

export type TrackFetchTrack<Config> = Readonly<{
  base: Readonly<Pick<TrackBase, "id" | "display">>;
  type: string;
  config: Config extends object ? Readonly<Config> : Config;
}>;

export type TrackFetchDemand = Readonly<{
  /** Viewport is within the browser cutoff, independent of the width guard. */
  basePairDetail: boolean;
  assembly: AssemblyDefinition;
  region: Readonly<GenomicRegion>;
  visibleRegion: Readonly<GenomicRegion>;
  width: number;
}>;

/**
 * Storage for fetcher-owned values that persist across fetches for the
 * lifetime of one track in one mounted browser. Keys are local to the calling
 * track; core scopes them by browser instance, track type, and track ID.
 * Values are never inspected or evicted by core. Removing the track or
 * unmounting the browser releases every stored value.
 */
export type TrackResources = Readonly<{
  get<T>(key: string): T | undefined;
  set(key: string, value: unknown): void;
  delete(key: string): void;
  clear(): void;
}>;

export type TrackFetchContext<Config> = Readonly<{
  track: TrackFetchTrack<Config>;
  demand: TrackFetchDemand;
  resources: TrackResources;
  /**
   * Aborts when the browser no longer needs this request, such as after the
   * view moves again or the track is removed. Pass it to reader calls so
   * superseded downloads stop. The browser ignores results of aborted requests.
   */
  signal?: AbortSignal;
}>;

export type TrackFetch<Config, Data> = (context: TrackFetchContext<Config>) => Promise<Data>;

export type TrackRendererProps<Config, Data> = {
  id: string;
  config: Config;
  color: string;
  data: Data;
  visibleRegion: GenomicRegion;
  region: GenomicRegion;
  width: number;
  height: number;
};

export type TrackRenderer<Config, Data> = ComponentType<TrackRendererProps<Config, Data>>;

/**
 * A mounted v2 implementation can pair its own data representation with matching
 * renderers. One instance serves all rows of this module in one browser.
 */
export type TrackViewport<Config, Data> = {
  fetch: TrackFetch<Config, Data>;
  render: Record<string, TrackRenderer<Config, Data>>;
  /**
   * Optionally draw a non-interactive, viewport-sized SVG while moving or
   * awaiting detail. Return false to keep the transformed original instead.
   * The supplied group is private to this row. Do not mutate the React tree.
   */
  paintPreview?(
    group: SVGGElement,
    props: TrackRendererProps<Config, Data> & {
      display: string;
      /** Coalesced with the camera frame. Use when additional preview data arrives. */
      requestPaint(): void;
    },
  ): boolean;
  /** Reconcile shared work with this module's current rows, keyed by track ID. */
  retainTracks?(configs: ReadonlyMap<string, Config>): void;
  /** Release readers, workers, and speculative work when the last row leaves. */
  dispose?(): void;
};

export type TrackMutationErrorCode =
  | "INVALID_TRACK"
  | "UNKNOWN_TRACK_MODULE"
  | "DUPLICATE_TRACK_ID"
  | "TRACK_NOT_FOUND"
  | "INVALID_TRACK_SET"
  | "TRACK_SET_NOT_FOUND"
  | "INVALID_TRACK_ORDER"
  | "INTERACTION_BLOCKED";

export type TrackMutationResult = { ok: true } | MutationFailure<TrackMutationErrorCode>;

export type TrackBaseUpdate = Partial<Omit<TrackBase, "id">>;

export type TrackUpdate<Config, InteractionItem = unknown> = {
  base?: TrackBaseUpdate;
  config?: Partial<Config>;
  /** Replaces the whole record, unlike `base` and `config`, so a key left out is removed. */
  metadata?: TrackMetadata;
  interaction?: Partial<TrackInteraction<InteractionItem, Config>>;
};

export type ReadonlyTrackInstance<Config, InteractionItem = unknown> = Readonly<{
  type: string;
  base: Readonly<TrackBase>;
  config: Config extends object ? Readonly<Config> : Config;
  source: TrackSource;
  metadata?: Readonly<TrackMetadata>;
  interaction?: Readonly<TrackInteraction<InteractionItem, Config>>;
}>;

export type TrackSettingsProps<Config, InteractionItem = unknown> = {
  track: ReadonlyTrackInstance<Config, InteractionItem>;
  displayOptions: readonly string[];
  updateTracksOfType: (
    createUpdate: (
      track: ReadonlyTrackInstance<Config, InteractionItem>,
    ) => TrackUpdate<Config, InteractionItem>,
  ) => TrackMutationResult;
  updateTrack: (update: TrackUpdate<Config, InteractionItem>) => TrackMutationResult;
};

export type TrackSettingsComponent<Config, InteractionItem = unknown> = ComponentType<
  TrackSettingsProps<Config, InteractionItem>
>;

export type TrackTooltipComponent<Item, Config> = ComponentType<{
  item: Item;
  context: TrackRuntimeContext<Config>;
}>;

/**
 * A selected feature's details, which the browser renders into the host's container while
 * `GenomeBrowser`'s `featureDetails` is given. `context` is the track's as of now, so it follows
 * edits made while the details show.
 */
export type TrackDetailsComponent<DetailsItem, Config> = ComponentType<{
  item: DetailsItem;
  context: TrackRuntimeContext<Config>;
}>;

export type TrackCreateInputSchema<
  ConfigSchema extends z.ZodObject,
  Display extends string = string,
> = z.ZodObject<
  {
    base: z.ZodObject<
      {
        id: z.ZodString;
        title: z.ZodString;
        display: z.ZodDefault<z.ZodType<Display, Display>>;
        height: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodString>;
      },
      z.core.$strict
    >;
    source: z.ZodDefault<z.ZodType<TrackSource, TrackSource>>;
    config: ConfigSchema;
    metadata: z.ZodOptional<typeof trackMetadataSchema>;
  },
  z.core.$strict
>;

export type TrackModule<
  Type extends string,
  ConfigSchema extends z.ZodObject,
  Data,
  Item = unknown,
  Display extends string = string,
  DetailsItem = Item,
> = {
  type: Type;
  /** Marks a coordinate ruler that can accompany track image downloads. */
  isRuler?: boolean;
  displays: Display[];
  configSchema: ConfigSchema;
  createInputSchema: TrackCreateInputSchema<ConfigSchema, Display>;
  create(
    input: TrackCreateInput<z.input<ConfigSchema>, Display>,
    interaction?: TrackInteraction<Item, z.output<ConfigSchema>>,
  ): TrackInstance<z.output<ConfigSchema>, Item> & { type: Type };
  validate(instance: unknown): TrackInstance<z.output<ConfigSchema>, Item> & { type: Type };
  fetch: TrackFetch<z.output<ConfigSchema>, Data>;
  render: Record<string, TrackRenderer<z.output<ConfigSchema>, Data>>;
  /** Private viewport data stays paired with its renderers inside the mounted browser. */
  createViewport?: AnyTrackModule["createViewport"];
  settingsComponent?: TrackSettingsComponent<z.output<ConfigSchema>, Item>;
  tooltipComponent?: TrackTooltipComponent<Item, z.output<ConfigSchema>>;
  /** Shows a selected feature's details in the host's container. See `useFeatureDetails`. */
  detailsComponent?: TrackDetailsComponent<DetailsItem, z.output<ConfigSchema>>;
};

export type AnyTrackModule = {
  type: string;
  isRuler?: boolean;
  displays: string[];
  configSchema: z.ZodObject;
  createInputSchema: TrackCreateInputSchema<z.ZodObject, string>;
  create(input: unknown, interaction?: AnyTrackInteraction): AnyTrackInstance;
  validate(instance: unknown): AnyTrackInstance;
  fetch: unknown;
  render: Record<string, unknown>;
  createViewport?: () =>
    | {
        fetch: unknown;
        render: Record<string, unknown>;
        paintPreview?: unknown;
        retainTracks?: unknown;
        dispose?(): void;
      }
    | undefined;
  settingsComponent?: unknown;
  tooltipComponent?: unknown;
  detailsComponent?: unknown;
};
export type AnyTrackInstance = {
  type: string;
  base: TrackBase;
  config: Record<string, unknown>;
  source: TrackSource;
  metadata?: TrackMetadata;
  interaction?: AnyTrackInteraction;
};
/**
 * A track as its row draws it. Rows never draw metadata, so it is left out: editing metadata
 * doesn't render the row, and row code can't read a stale copy.
 */
export type DrawnTrack = Omit<AnyTrackInstance, "metadata">;
export type ModuleCreateInput<M extends AnyTrackModule> = z.input<M["createInputSchema"]>;
export type ModuleInstance<M extends AnyTrackModule> = M extends AnyTrackModule
  ? ReturnType<M["validate"]>
  : never;
