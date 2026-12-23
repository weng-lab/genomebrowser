import { defineEval, type ToolStub } from "eve/evals";
import { browser, tool } from "./stubs";

// The Library holds the track asked for, so the agent can add it without a URL.
const found = {
  id: "encode-liver::ENCFF000HEP-h3k27ac",
  collectionId: "encode-liver",
  collection: "Liver",
  title: "H3K27ac ChIP-seq: HepG2",
  type: "bigwig",
  metadata: { Biosample: "HepG2", Assay: "ChIP-seq", Target: "H3K27ac", Tissue: "Liver" },
};
const library: ToolStub[] = [
  {
    id: "list-liver",
    tool: tool("list_collections"),
    outcome: {
      response: {
        assembly: "hg38",
        collections: [
          {
            id: "encode-liver",
            name: "Liver",
            source: "library",
            trackCount: 83,
            group: "SCREEN",
            description: "Signals, cCREs, and ChromHMM states from 21 ENCODE liver biosamples.",
          },
        ],
      },
    },
  },
  {
    id: "find-hepg2",
    tool: tool("find_collection_tracks"),
    outcome: { response: { total: 1, tracks: [found], fields: [] } },
  },
  {
    id: "add-hepg2",
    tool: tool("add_collection_tracks"),
    outcome: {
      response: {
        added: [{ id: "added", title: found.title, type: found.type }],
        skipped: [],
      },
    },
  },
  ...browser,
];

export default defineEval({
  description: "Finds a track in the Library and adds it, instead of asking for a URL.",
  async test(t) {
    const session = await t.session({ stubs: library });
    await session.send("Add the HepG2 H3K27ac ChIP-seq signal.");
    t.succeeded();
    t.calledTool(tool("find_collection_tracks"));
    t.calledTool(tool("add_collection_tracks"), {
      input: (input: unknown) => {
        const { trackIds } = input as { trackIds?: string[] };
        return trackIds?.length === 1 && trackIds[0] === found.id;
      },
      count: 1,
    });
    t.notCalledTool(tool("add_tracks_from_urls"));
  },
});
