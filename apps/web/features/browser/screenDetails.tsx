import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import type { AnyTrackModule, TrackDetailsComponent } from "@weng-lab/genomebrowser";
import type { CcreBigBedConfig, CcreBigBedRow } from "@weng-lab/genomebrowser-tracks/ccre";
import type { GeneConfig, GeneInteractionTarget } from "@weng-lab/genomebrowser-tracks/gene";

const screenUrl = "https://screen.wenglab.org";

/** SCREEN's name for each assembly it covers, by the browser's assembly ID. */
const screenAssemblies: Partial<Record<string, string>> = { hg38: "GRCh38", mm10: "mm10" };

/**
 * The track modules with gene and cCRE details that link to the selected gene or cCRE in
 * SCREEN, for an assembly SCREEN covers. Every other module, and every other assembly's, is
 * left as it is.
 */
export function withScreenDetails<Modules extends readonly AnyTrackModule[]>(
  modules: Modules,
  assemblyId: string,
): Modules {
  const assembly = screenAssemblies[assemblyId];
  if (!assembly) return modules;
  const page = (kind: "gene" | "ccre", id: string) =>
    `${screenUrl}/${assembly}/${kind}/${encodeURIComponent(id)}`;
  return modules.map((module) => {
    if (module.type === "ccre-bigbed") {
      const details = module.detailsComponent as TrackDetailsComponent<
        CcreBigBedRow,
        CcreBigBedConfig
      >;
      return {
        ...module,
        detailsComponent: withScreenLink(details, (item) => item.name && page("ccre", item.name)),
      };
    }
    if (module.type === "gene") {
      const details = module.detailsComponent as TrackDetailsComponent<
        GeneInteractionTarget,
        GeneConfig
      >;
      return {
        ...module,
        detailsComponent: withScreenLink(
          details,
          (item) => item.feature.geneName && page("gene", item.feature.geneName),
        ),
      };
    }
    return module;
  }) as unknown as Modules;
}

/** A module's details, followed by a link to the feature's SCREEN page when it has one. */
function withScreenLink<Item, Config>(
  Details: TrackDetailsComponent<Item, Config>,
  href: (item: Item) => string | undefined,
): TrackDetailsComponent<Item, Config> {
  return function ScreenDetails(props) {
    const url = href(props.item);
    return (
      <Stack spacing={2}>
        <Details {...props} />
        {url && (
          <Link href={url} target="_blank" rel="noopener noreferrer" variant="body2">
            View in SCREEN
          </Link>
        )}
      </Stack>
    );
  };
}
