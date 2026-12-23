import type { TrackDetailsComponent, TrackRuntimeContext } from "@weng-lab/genomebrowser";
import type { ReactNode } from "react";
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

/** A page about a feature, such as its entry in a database, opened by a button across from its name. */
export type FeatureLink<Item, Config> = {
  /**
   * The feature's page, or undefined to leave the feature without the button. Called like a React
   * hook on every render of the details, so it may use hooks to look the page up, returning
   * undefined until it's found.
   */
  useHref: (item: Item, context: TrackRuntimeContext<Config>) => string | undefined;
  /** What the button does, such as "Open in SCREEN", shown on hover and read by screen readers. */
  label: string;
  /** The button's icon, such as the site's logo. Defaults to an open-in-new-tab icon. */
  icon?: ReactNode;
};

/** How a host customizes a module's feature details. */
export type FeatureDetailsOptions<Item, Config> = {
  /** A page about the feature, opened in a new tab by a button across from the feature's name. */
  featureLink?: FeatureLink<Item, Config>;
};

/**
 * A module's `detailsComponent` that shows a selected feature's fields, as its tooltip does.
 * Untitled features are headed by the track's title.
 */
export function featureFieldDetails<Item, Config>(
  fields: FeatureFields<Item, Config>,
  { featureLink }: FeatureDetailsOptions<Item, Config> = {},
): TrackDetailsComponent<Item, Config> {
  const useHref = featureLink?.useHref ?? noHref;
  return function FeatureFieldDetails({ item, context }) {
    const { title, titleColor, rows } = fields(item, context);
    const href = useHref(item, context);
    return (
      <FeatureDetailsPane
        title={title || context.base.title}
        color={titleColor}
        link={
          featureLink && title && href
            ? { href, label: featureLink.label, icon: featureLink.icon }
            : undefined
        }
      >
        <DetailsFields rows={rows} />
      </FeatureDetailsPane>
    );
  };
}

const noHref = () => undefined;
