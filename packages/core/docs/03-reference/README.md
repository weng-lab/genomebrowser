# Core API reference

Import browser APIs and types from `@weng-lab/genomebrowser`. The **Import** column lists subpaths you can use without loading React. The package also installs the `genomebrowser` CLI.

## Browse by area

- [Browser setup](01-browserSetup/README.md): Render a browser, create its stores, and use the track controls.
- [Assemblies and regions](02-assembliesAndRegions/README.md): Choose sequence definitions and parse or validate genomic regions.
- [Track definition](03-trackDefinition/README.md): Define modules, create instances, fetch data, and supply settings forms.
- [Renderer integration](04-rendererIntegration/README.md): Draw track data and connect SVG content to interactions, tooltips, and automatic sizing.
- [Collections and schemas](05-collectionsAndSchemas/README.md): Define track collections, validate their input, and generate JSON schemas for editors.

## Public export index

Look up an export below to find its documentation. Store methods and module members are documented on the corresponding store or module page.

### Browser setup

| Exports                                                                                                                                                                                                             | Reference                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GenomeBrowser`, `GenomeBrowserProps`, `TrackSettingsHost`                                                                                                                                                          | [GenomeBrowser](01-browserSetup/GenomeBrowser.md)                                                                                                                          |
| `TrackSettingsFields`, `useTrackSettingsActions`, `TrackSettingsActions`                                                                                                                                            | [Your own pane](01-browserSetup/GenomeBrowser.md#your-own-pane)                                                                                                            |
| `FeatureDetailsHost`                                                                                                                                                                                                | [Feature details](01-browserSetup/GenomeBrowser.md#feature-details)                                                                                                        |
| `TrackSetSettingsHost`, `TrackSetSettingsFields`, `useTrackSetSettingsActions`, `TrackSetSettingsActions`                                                                                                           | [Track-set settings](01-browserSetup/GenomeBrowser.md#track-set-settings)                                                                                                  |
| `createBrowserStore`, `BrowserStoreInput`                                                                                                                                                                           | [Store creation](01-browserSetup/browserStore.md#createbrowserstore-and-browserstoreinput)                                                                                 |
| `BrowserStore`, `BrowserStoreInstance`                                                                                                                                                                              | [State and store instance](01-browserSetup/browserStore.md#browserstore-and-browserstoreinstance)                                                                          |
| `BrowserRegionMutationResult`, `BrowserRegionMutationErrorCode`                                                                                                                                                     | [Navigation results](01-browserSetup/browserStore.md#browserregionmutationresult-and-browserregionmutationerrorcode)                                                       |
| `BasePairDetailSettings`, `BasePairDetailMutationResult`                                                                                                                                                            | [Base-pair detail settings](01-browserSetup/browserStore.md#base-pair-detail)                                                                                              |
| `BrowserViewportMutationResult`                                                                                                                                                                                     | [Fixed width](01-browserSetup/browserStore.md#fixed-width)                                                                                                                 |
| `BrowserSelectionMode`, `SelectionHighlightStyle`, `BrowserSelectionMutationResult`                                                                                                                                 | [Selection](01-browserSetup/browserStore.md#selection)                                                                                                                     |
| `BrowserHighlightMutationResult`, `Highlight`, `createHighlightId`                                                                                                                                                  | [Highlights](01-browserSetup/browserStore.md#highlights)                                                                                                                   |
| `useGenomeBrowser`, `useHasGenomeBrowser`, `GenomeBrowserStores`                                                                                                                                                    | [Hosting browser stores](01-browserSetup/useGenomeBrowser.md#usegenomebrowser)                                                                                             |
| `createTrackStore`, `TrackStoreOptions`                                                                                                                                                                             | [Store creation](01-browserSetup/trackStore.md#createtrackstore-and-trackstoreoptions)                                                                                     |
| `TrackStore`, `TrackStoreInstance`                                                                                                                                                                                  | [State and store instance](01-browserSetup/trackStore.md#trackstore-and-trackstoreinstance), [bulk track and set changes](01-browserSetup/trackStore.md#applytrackchanges) |
| `ModuleRegistry`                                                                                                                                                                                                    | [Module registry](01-browserSetup/trackStore.md#moduleregistry)                                                                                                            |
| `MutationFailure`, `TrackMutationErrorCode`, `TrackMutationResult`                                                                                                                                                  | [Mutation results](01-browserSetup/trackStore.md#mutation-results)                                                                                                         |
| `TrackUpdate`, `TrackBaseUpdate`                                                                                                                                                                                    | [Update patches](01-browserSetup/trackStore.md#trackupdate-and-trackbaseupdate)                                                                                            |
| `useTrackDownload`, `TrackDownload`, `TrackDownloadOptions`, `TrackImageFormat`                                                                                                                                     | [Track image downloads](01-browserSetup/useTrackDownload.md#api)                                                                                                           |
| `useBrowserDownload`, `BrowserDownload`, `BrowserDownloadOptions`                                                                                                                                                   | [Experimental browser downloads](01-browserSetup/useBrowserDownload.md#api)                                                                                                |
| `exportBrowserImage`, `saveBrowserImage`, `getDefaultImageFilename`, `BrowserImage`                                                                                                                                 | [Browser image export](01-browserSetup/exportBrowserImage.md#api)                                                                                                          |
| `TrackSet`, `TrackSetInput`                                                                                                                                                                                         | [Track sets](01-browserSetup/trackSets.md#trackset-and-tracksetinput)                                                                                                      |
| `TrackMoveSource`, `TrackMoveDestination`                                                                                                                                                                           | [Atomic track placement](01-browserSetup/trackSets.md#movetrackitem-trackmovesource-and-trackmovedestination)                                                              |
| `getTrackBlocks`, `TrackBlock`, `TrackSetOrder`, `getTrackSortFields`, `getTrackSortValueTypes`, `sortTrackItems`, `TrackSortOption`, `TrackSortRule`, `TrackSortDirection`, `TrackSortValue`, `TrackSortValueType` | [Track blocks and sorting](01-browserSetup/trackSets.md#read-the-current-order-as-blocks)                                                                                  |
| `TrackSettingsPanel`                                                                                                                                                                                                | [Hosted forms](03-trackDefinition/trackSettings.md#tracksettingspanel)                                                                                                     |
| `TrackSettingsScope`, `usePendingSetting`, `PendingSetting`                                                                                                                                                         | [Work that outlives the form](03-trackDefinition/trackSettings.md#work-that-outlives-the-form)                                                                             |
| `TrackSettingsSection`, `TrackSettingsSectionProps`                                                                                                                                                                 | [Settings sections](03-trackDefinition/trackSettings.md#tracksettingssection)                                                                                              |
| `ColorField`, `ColorFieldProps`, `ColorFieldProvider`, `ColorFieldProviderProps`                                                                                                                                    | [ColorField](03-trackDefinition/ColorField.md#api)                                                                                                                         |
| `useDraftController`, `DraftController`, `DraftControllerOptions`, `DraftValidation`, `DraftCommitResult`                                                                                                           | [useDraftController](03-trackDefinition/useDraftController.md#signature)                                                                                                   |

### Server-side track order

The `/track-order` entry loads without React. It is the only entry that exports `retainTrackMembership`.

| Import         | Exports                                                                                          | Reference                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `/track-order` | `getTrackBlocks`, `TrackBlock`, `TrackSet`, `TrackSetOrder`                                      | [Track blocks](01-browserSetup/trackSets.md#read-the-current-order-as-blocks)    |
| `/track-order` | `getTrackSortFields`, `sortTrackItems`, `TrackSortOption`, `TrackSortRule`, `TrackSortDirection` | [Sorting](01-browserSetup/trackSets.md#server-side-track-order)                  |
| `/track-order` | `retainTrackMembership`                                                                          | [Membership after removal](01-browserSetup/trackSets.md#server-side-track-order) |

### Assemblies and regions

| Exports                                          | Reference                                                                                    |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `createAssemblyDefinition`, `AssemblyDefinition` | [Custom assemblies](02-assembliesAndRegions/assemblies.md#createassemblydefinition)          |
| `hg38`, `mm10`, `ce11`, `dm6`, `tair10`          | [Built-in assemblies](02-assembliesAndRegions/assemblies.md#built-in-assemblies)             |
| `GenomicRegion`                                  | [Coordinates](02-assembliesAndRegions/regions.md#coordinates)                                |
| `parseRegion`                                    | [String parsing](02-assembliesAndRegions/regions.md#parseregion)                             |
| `formatDisplayRegion`, `parseDisplayRegion`      | [Display regions](02-assembliesAndRegions/regions.md#display-regions)                        |
| `normalizeRegion`                                | [Region normalization](02-assembliesAndRegions/regions.md#normalizeregion)                   |
| `RegionResult`, `RegionErrorCode`                | [Normalization results](02-assembliesAndRegions/regions.md#regionresult-and-regionerrorcode) |

### Server-side genome helpers

Use [`@weng-lab/genomebrowser/genome`](02-assembliesAndRegions/regions.md#server-side-validation) to validate regions and check reserved track fields without loading React.

| Import    | Exports                                 | Reference                                                                             |
| --------- | --------------------------------------- | ------------------------------------------------------------------------------------- |
| `/genome` | `hg38`, `mm10`, `ce11`, `dm6`, `tair10` | [Built-in assemblies](02-assembliesAndRegions/assemblies.md#built-in-assemblies)      |
| `/genome` | `parseDisplayRegion`                    | [Display regions](02-assembliesAndRegions/regions.md#display-regions)                 |
| `/genome` | `normalizeRegion`                       | [Region normalization](02-assembliesAndRegions/regions.md#normalizeregion)            |
| `/genome` | `builtInTrackFields`                    | [Reserved track fields](03-trackDefinition/trackMetadataEditor.md#builtintrackfields) |

### Track definition

| Exports                                                                                                           | Reference                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `defineTrackModule`                                                                                               | [defineTrackModule](03-trackDefinition/defineTrackModule.md#definetrackmodule)                                                     |
| `TrackModule`, `ModuleCreateInput`, `ModuleInstance`, `AnyTrackModule`, `AnyTrackInstance`, `AnyTrackInteraction` | [TrackModule and inferred types](03-trackDefinition/defineTrackModule.md#trackmodule-and-inferred-types)                           |
| `TrackCreateInput`, `TrackBaseInput`, `TrackSource`                                                               | [TrackCreateInput and TrackBaseInput](03-trackDefinition/trackInstances.md#trackcreateinput-and-trackbaseinput)                    |
| `TrackInstance`, `TrackBase`, `ReadonlyTrackInstance`                                                             | [TrackInstance and TrackBase](03-trackDefinition/trackInstances.md#trackinstance-and-trackbase)                                    |
| `TrackMetadata`                                                                                                   | [TrackMetadata](03-trackDefinition/trackInstances.md#trackmetadata)                                                                |
| `TrackMetadataEditor`, `TrackMetadataEditorProps`                                                                 | [TrackMetadataEditor](03-trackDefinition/trackMetadataEditor.md#trackmetadataeditorprops)                                          |
| `TrackMetadataRow`, `TrackMetadataValueType`                                                                      | [Metadata rows](03-trackDefinition/trackMetadataEditor.md#trackmetadatarow-and-trackmetadatavaluetype)                             |
| `metadataRows`                                                                                                    | [metadataRows](03-trackDefinition/trackMetadataEditor.md#metadatarows)                                                             |
| `metadataFromRows`, `TrackMetadataRowsResult`, `TrackMetadataRowProblem`                                          | [metadataFromRows](03-trackDefinition/trackMetadataEditor.md#metadatafromrows-trackmetadatarowsresult-and-trackmetadatarowproblem) |
| `builtInTrackFields`                                                                                              | [builtInTrackFields](03-trackDefinition/trackMetadataEditor.md#builtintrackfields)                                                 |
| `TrackFetch`, `TrackFetchContext`, `TrackFetchTrack`, `TrackFetchDemand`                                          | [Fetching data](03-trackDefinition/fetchingData.md#fetching-data)                                                                  |
| `TrackResources`                                                                                                  | [TrackResources](03-trackDefinition/fetchingData.md#trackresources)                                                                |
| `TrackSettingsComponent`, `TrackSettingsProps`                                                                    | [Settings](03-trackDefinition/trackSettings.md#settings)                                                                           |
| `fetchOnChange`                                                                                                   | [fetchOnChange](03-trackDefinition/fetchOnChange.md#fetchonchange)                                                                 |

### Renderer integration

| Exports                                                                                           | Reference                                                                                                                     |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `TrackRenderer`, `TrackRendererProps`                                                             | [Rendering](04-rendererIntegration/trackRenderer.md#rendering)                                                                |
| `TrackInteraction`, `TrackInteractionCallback`, `TrackRuntimeContext`, `TrackRendererInteraction` | [Interactions and tooltips](04-rendererIntegration/useInteraction.md#instance-callbacks)                                      |
| `useBasePairDetail`                                                                               | [Base-pair detail](04-rendererIntegration/useBasePairDetail.md#usebasepairdetail)                                             |
| `useBasePairDetailStatus`, `BasePairDetailStatus`                                                 | [Detail status and zoom target](04-rendererIntegration/useBasePairDetail.md#usebasepairdetailstatus-and-basepairdetailstatus) |
| `useInteraction`                                                                                  | [useInteraction](04-rendererIntegration/useInteraction.md#useinteraction)                                                     |
| `useTooltip`                                                                                      | [useTooltip](04-rendererIntegration/useTooltip.md#usetooltip)                                                                 |
| `useFeatureDetails`, `FeatureDetailsTarget`                                                       | [useFeatureDetails](04-rendererIntegration/useFeatureDetails.md#usefeaturedetails)                                            |
| `TrackDetailsComponent`                                                                           | [useFeatureDetails](04-rendererIntegration/useFeatureDetails.md#usefeaturedetails)                                            |
| `useAutoTrackHeight`, `AutoTrackHeightOptions`                                                    | [useAutoTrackHeight](04-rendererIntegration/useAutoTrackHeight.md#useautotrackheight)                                         |
| `TrackOverlay`, `TrackOverlayProps`                                                               | [TrackOverlay](04-rendererIntegration/TrackOverlay.md)                                                                        |
| `TrackLabel`, `TrackLabelProps`                                                                   | [TrackLabel](04-rendererIntegration/TrackLabel.md)                                                                            |
| `TrackTooltipComponent`                                                                           | [Tooltip component](04-rendererIntegration/useTooltip.md#tracktooltipcomponent)                                               |

### Collections and schemas

| Exports                             | Reference                                                                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `TrackCollection`                   | [TrackCollection](05-collectionsAndSchemas/trackCollection.md#trackcollection)                                                       |
| `trackMetadataFields`               | [trackMetadataFields](05-collectionsAndSchemas/trackCollection.md#trackmetadatafields)                                               |
| `validateTrackCollection`           | [validateTrackCollection](05-collectionsAndSchemas/validateTrackCollection.md#validatetrackcollection)                               |
| `generateTrackCollectionJsonSchema` | [generateTrackCollectionJsonSchema](05-collectionsAndSchemas/generateTrackCollectionJsonSchema.md#generatetrackcollectionjsonschema) |

The [schema CLI](05-collectionsAndSchemas/schemaCli.md) documents `genomebrowser schema`, including file output and `--check`. The supplied modules determine the generated schema.

### Restoring track order

| Import         | Exports                                | Reference                                                                   |
| -------------- | -------------------------------------- | --------------------------------------------------------------------------- |
| `/track-order` | `getOrderedTracks`, `validateTrackIds` | [Restoring track order](01-browserSetup/trackSets.md#restoring-track-order) |

Return to [Parent documentation](../README.md).
