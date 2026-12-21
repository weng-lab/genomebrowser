import type { TrackDetailsComponent, TrackRuntimeContext } from "@weng-lab/genomebrowser";
import { DetailsFields, FeatureDetailsPane } from "./featureDetails";
import type { TrackTooltipProps } from "./tooltips";

/** What a feature shows: the same title and rows in its tooltip and its details. */
export type FeatureFields<Item, Config> = (
  item: Item,
  context: TrackRuntimeContext<Config>,
) => TrackTooltipProps;

/** How a host customizes a module's feature details. */
export type FeatureDetailsOptions<Item, Config> = {
  /**
   * A page about the feature, such as its entry in a database. The feature's name in its
   * details links to it, opening in a new tab. Return undefined to leave the name unlinked.
   */
  featureLink?: (item: Item, context: TrackRuntimeContext<Config>) => string | undefined;
};

/**
 * A module's `detailsComponent` that shows a selected feature's fields, as its tooltip does.
 * Untitled features are headed by the track's title.
 */
export function featureFieldDetails<Item, Config>(
  fields: FeatureFields<Item, Config>,
  { featureLink }: FeatureDetailsOptions<Item, Config> = {},
): TrackDetailsComponent<Item, Config> {
  return function FeatureFieldDetails({ item, context }) {
    const { title, titleColor, rows } = fields(item, context);
    return (
      <FeatureDetailsPane
        title={title || context.base.title}
        color={titleColor}
        href={title ? featureLink?.(item, context) : undefined}
      >
        <DetailsFields rows={rows} />
      </FeatureDetailsPane>
    );
  };
}
