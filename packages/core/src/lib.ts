export type { MutationFailure } from "./mutation";

// Browser setup
export { GenomeBrowser } from "./browser/GenomeBrowser";
export type { GenomeBrowserProps } from "./browser/GenomeBrowser";
export type { TrackSetSettingsHost, TrackSettingsHost } from "./browser/settings/types";
export type { FeatureDetailsHost, FeatureDetailsTarget } from "./browser/details/types";
export { TrackSetSettingsFields } from "./browser/settings/TrackSetSettingsFields";
export { TrackSettingsFields } from "./browser/settings/TrackSettingsFields";
export { TrackSettingsScope } from "./browser/settings/TrackSettingsScope";
export { usePendingSetting } from "./browser/settings/pendingSettings";
export type { PendingSetting } from "./browser/settings/pendingSettings";
export {
  useTrackSetSettingsActions,
  useTrackSettingsActions,
} from "./browser/settings/trackSettingsActions";
export type {
  TrackSetSettingsActions,
  TrackSettingsActions,
} from "./browser/settings/trackSettingsActions";
export { createBrowserStore } from "./browser/state/browserStore";
export { createHighlightId } from "./browser/viewport/createHighlightId";
export type {
  BasePairDetailSettings,
  BasePairDetailMutationResult,
  BrowserSelectionMode,
  BrowserSelectionMutationResult,
  BrowserHighlightMutationResult,
  SelectionHighlightStyle,
  BrowserRegionMutationErrorCode,
  BrowserRegionMutationResult,
  BrowserStore,
  BrowserStoreInput,
  BrowserStoreInstance,
  BrowserViewportMutationResult,
  Highlight,
} from "./browser/state/browserStore";
export { createTrackStore } from "./browser/state/trackStore";
export type { TrackStore, TrackStoreInstance, TrackStoreOptions } from "./browser/state/trackStore";
export { getTrackBlocks } from "./browser/state/trackSets";
export type { TrackBlock, TrackSet, TrackSetInput, TrackSetOrder } from "./browser/state/trackSets";
export {
  getTrackSortFields,
  getTrackSortValueTypes,
  sortTrackItems,
} from "./browser/state/trackSort";
export type {
  TrackSortDirection,
  TrackSortOption,
  TrackSortRule,
  TrackSortValue,
  TrackSortValueType,
} from "./browser/state/trackSort";
export type { TrackMoveSource, TrackMoveDestination } from "./browser/state/trackPlacement";
export type { ModuleRegistry } from "./modules/registry";
export { useGenomeBrowser, useHasGenomeBrowser } from "./browser/state/browserContextState";
export type { GenomeBrowserStores } from "./browser/state/browserContextState";

export { useTrackDownload } from "./browser/download/useTrackDownload";
export type {
  TrackDownload,
  TrackDownloadOptions,
  TrackImageFormat,
} from "./browser/download/useTrackDownload";
export { useBrowserDownload } from "./browser/download/useBrowserDownload";
export type { BrowserDownload } from "./browser/download/useBrowserDownload";
export {
  exportBrowserImage,
  getDefaultImageFilename,
  saveBrowserImage,
} from "./browser/download/browserImage";
export type { BrowserDownloadOptions, BrowserImage } from "./browser/download/browserImage";

// Assemblies and regions
export { createAssemblyDefinition } from "./genome/assembly";
export type { AssemblyDefinition } from "./genome/assembly";
export { hg38, mm10, ce11, dm6, tair10 } from "./genome/presets";
export {
  formatDisplayRegion,
  normalizeRegion,
  parseDisplayRegion,
  parseRegion,
} from "./genome/region";
export type { GenomicRegion, RegionErrorCode, RegionResult } from "./genome/region";

// Track definition
export { TrackSettingsPanel } from "./browser/settings/TrackSettingsPanel";
export { TrackSettingsSection } from "./browser/settings/TrackSettingsSection";
export type { TrackSettingsSectionProps } from "./browser/settings/TrackSettingsSection";
export { ColorField, ColorFieldProvider } from "./browser/settings/ColorField";
export type { ColorFieldProps, ColorFieldProviderProps } from "./browser/settings/ColorField";
export { useDraftController } from "./browser/settings/draftInput";
export type {
  DraftCommitResult,
  DraftController,
  DraftControllerOptions,
  DraftValidation,
} from "./browser/settings/draftInput";
export { defineTrackModule } from "./modules/defineTrackModule";
export { fetchOnChange } from "./modules/fetchOnChange";
export type {
  AnyTrackInstance,
  AnyTrackInteraction,
  AnyTrackModule,
  ModuleCreateInput,
  ModuleInstance,
  ReadonlyTrackInstance,
  TrackBase,
  TrackBaseInput,
  TrackBaseUpdate,
  TrackCreateInput,
  TrackFetch,
  TrackFetchContext,
  TrackFetchDemand,
  TrackFetchTrack,
  TrackInstance,
  TrackMetadata,
  TrackMutationResult,
  TrackMutationErrorCode,
  TrackModule,
  TrackResources,
  TrackSettingsComponent,
  TrackSource,
  TrackSettingsProps,
  TrackUpdate,
} from "./modules/types";
export { builtInTrackFields, trackMetadataFields } from "./modules/trackMetadata";
export { TrackMetadataEditor } from "./browser/settings/metadata/TrackMetadataEditor";
export type { TrackMetadataEditorProps } from "./browser/settings/metadata/TrackMetadataEditor";
export { metadataFromRows, metadataRows } from "./browser/settings/metadata/metadataRows";
export type {
  TrackMetadataRow,
  TrackMetadataRowProblem,
  TrackMetadataRowsResult,
  TrackMetadataValueType,
} from "./browser/settings/metadata/metadataRows";

// Renderer integration
export type { BasePairDetailStatus } from "./browser/viewport/basePairDetail";
export { useBasePairDetail, useBasePairDetailStatus } from "./browser/viewport/basePairDetail";
export type {
  TrackRenderer,
  TrackRendererProps,
  TrackRendererInteraction,
  TrackInteraction,
  TrackInteractionCallback,
  TrackRuntimeContext,
  TrackTooltipComponent,
  TrackDetailsComponent,
} from "./modules/types";
export { useInteraction } from "./modules/trackRuntimeState";
export { useTooltip } from "./browser/tooltip/useTooltip";
export { useFeatureDetails } from "./browser/details/useFeatureDetails";
export { useAutoTrackHeight } from "./browser/track-row/layout/useAutoTrackHeight";
export type { AutoTrackHeightOptions } from "./browser/track-row/layout/useAutoTrackHeight";
export { TrackOverlay } from "./browser/track-overlay/TrackOverlay";
export type { TrackOverlayProps } from "./browser/track-overlay/TrackOverlay";
export { TrackLabel } from "./browser/track-overlay/TrackLabel";
export type { TrackLabelProps } from "./browser/track-overlay/TrackLabel";

// Collections and schemas
export { validateTrackCollection } from "./collections/validateTrackCollection";
export { generateTrackCollectionJsonSchema } from "./collections/generateJsonSchema";
export type { TrackCollection } from "./collections/collectionSchema";
