import { createRoot } from "react-dom/client";
import {
  GenomeBrowser,
  createBrowserStore,
  createTrackStore,
  type AnyTrackModule,
  type BrowserStoreInput,
  type ModuleCreateInput,
} from "@weng-lab/genomebrowser";
import { firstPartyTrackModules } from "../../src/lib";
import { ClinGenExample } from "./ClinGenExample";
import { ClinVarExample } from "./ClinVarExample";

type Module = (typeof firstPartyTrackModules)[number];
type Track = {
  [M in Module as M["type"]]: { type: M["type"] } & ModuleCreateInput<M>;
}[Module["type"]];

const root = createRoot(document.getElementById("root")!);
const marginWidth = 100;
const assembly = { id: "test", chromosomes: { chr1: 12000 } };
type View = Omit<BrowserStoreInput, "assembly"> & {
  assembly?: BrowserStoreInput["assembly"];
  tracks: readonly Track[];
  sizing?: "fixed" | "responsive";
  detailsFor?: string;
};

function mount({ tracks: inputs, sizing = "fixed", detailsFor, ...options }: View) {
  const browser = createBrowserStore({ assembly, marginWidth, ...options });
  const modules: readonly AnyTrackModule[] = firstPartyTrackModules;
  const tracks = createTrackStore({
    modules: firstPartyTrackModules,
    tracks: inputs.map(({ type, ...input }) => {
      const module = modules.find((m) => m.type === type);
      if (!module) throw new Error("Unknown track type: " + type);
      return module.create(input);
    }),
  });
  const panel = document.getElementById("details")!;
  const featureDetails = detailsFor
    ? {
        containers: new Map([[detailsFor, panel]]),
        onOpen: () => {
          panel.hidden = false;
        },
      }
    : undefined;
  root.render(
    <GenomeBrowser
      browserStore={browser}
      trackStore={tracks}
      sizing={sizing}
      featureDetails={featureDetails}
    />,
  );
  return { browser, tracks };
}

declare global {
  interface Window {
    mount: typeof mount;
  }
}

const preview = new URLSearchParams(location.search);
if (preview.has("clinvar")) root.render(<ClinVarExample />);
else if (preview.has("clingen")) root.render(<ClinGenExample />);
else if (preview.has("test")) window.mount = mount;
else {
  const url = new URL("/scores.bw", location.href).href;
  const twoBitUrl = new URL("/reference.2bit", location.href).href;
  mount({
    region: { chromosome: "chr1", start: 190, end: 290 },
    sizing: "responsive",
    tracks: [
      {
        type: "ruler",
        base: { id: "ruler", title: "Coordinates" },
        config: { sequenceUrl: twoBitUrl },
      },
      { type: "dynseq", base: { id: "scores", title: "Dynseq" }, config: { url, twoBitUrl } },
      { type: "bigwig", base: { id: "signal", title: "BigWig" }, config: { url } },
    ],
  });
}
