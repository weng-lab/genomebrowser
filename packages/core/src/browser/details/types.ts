/**
 * Shows the details of a feature the user selects, such as a ClinVar variant, in the host's
 * elements, such as an app's side panel, instead of the track's own window. Each track's
 * details show in a container of their own.
 */
export type FeatureDetailsHost = {
  /** The user selected a feature in a track. Show that track's details, then add a container. */
  onOpen: (trackId: string) => void;
  /**
   * The element each track's details render into, by track ID. The browser renders them
   * through a portal, so they keep its stores and theme; an ID with no track renders nothing,
   * and a track with no selected feature yet shows a prompt to select one.
   */
  containers: ReadonlyMap<string, Element>;
};

/** Where a track renderer shows a selected feature's details while the host shows them. */
export type FeatureDetailsTarget<DetailsItem> = {
  /**
   * Shows `item` with the track module's `detailsComponent` in the host's container, replacing
   * the last feature's, and asks the host to show it. The browser keeps `item`, not the
   * renderer, so the details stay while the track loads new data.
   */
  show: (item: DetailsItem) => void;
};
