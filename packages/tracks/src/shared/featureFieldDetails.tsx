import type { TrackDetailsComponent, TrackRuntimeContext } from "@weng-lab/genomebrowser";
import { DetailsFields, FeatureDetailsPane } from "./featureDetails";
import type { TrackTooltipProps } from "./tooltips";

/** What a feature shows: the same title and rows in its tooltip and its details. */
export type FeatureFields<Item, Config> = (
  item: Item,
  context: TrackRuntimeContext<Config>,
) => TrackTooltipProps;

/**
 * A module's `detailsComponent` that shows a selected feature's fields, as its tooltip does.
 * Untitled features are headed by the track's title.
 */
export function featureFieldDetails<Item, Config>(
  fields: FeatureFields<Item, Config>,
): TrackDetailsComponent<Item, Config> {
  return function FeatureFieldDetails({ item, context }) {
    const { title, titleColor, rows } = fields(item, context);
    return (
      <FeatureDetailsPane title={title || context.base.title} color={titleColor}>
        <DetailsFields rows={rows} />
      </FeatureDetailsPane>
    );
  };
}
