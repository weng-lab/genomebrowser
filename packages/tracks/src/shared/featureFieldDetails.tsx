import type { TrackDetailsComponent, TrackRuntimeContext } from "@weng-lab/genomebrowser";
import { DetailsFields, FeatureDetailsPane, type DetailsField } from "./featureDetails";

/**
 * What a feature's details show: a title over labeled values, usually its tooltip's, though a
 * value may be a whole list the tooltip shortens.
 */
export type FeatureDetailsFields = {
  title?: string;
  titleColor?: string;
  rows: readonly DetailsField[];
};

/** What a feature shows, such as the same title and rows in its tooltip and its details. */
export type FeatureFields<Item, Config> = (
  item: Item,
  context: TrackRuntimeContext<Config>,
) => FeatureDetailsFields;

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
