import type { ToolStub } from "eve/evals";

// Every browser tool answers from here: evals have no tab, and a call no stub
// matches would run the real tool. Tools come from the `genomebrowser` connection.
export const tool = (name: string) => `genomebrowser__${name}`;

export const tracks = [
  {
    id: "genes",
    title: "GENCODE genes",
    type: "gene",
    pinned: false,
    urls: { url: "https://data.example.test/genes.bigBed" },
    metadata: {},
  },
  {
    id: "signal",
    title: "H3K27ac signal",
    type: "bigwig",
    pinned: false,
    urls: { url: "https://data.example.test/h3k27ac.bigWig" },
    metadata: {},
  },
];

const collection = { id: "collection", name: "Default collection", trackCount: 0 };

/** Answers for every browser tool; put rules an eval needs ahead of these. */
export const browser: ToolStub[] = [
  {
    id: "set-region",
    tool: tool("set_region"),
    outcome: {
      response: { region: { chromosome: "chr17", start: 7661778, end: 7687538 }, clamped: false },
    },
  },
  { id: "list-tracks", tool: tool("list_tracks"), outcome: { response: { tracks } } },
  {
    id: "add-tracks",
    tool: tool("add_tracks_from_urls"),
    outcome: { response: { tracks: [{ id: "added", title: "Added track", type: "bigbed" }] } },
  },
  {
    id: "set-metadata",
    tool: tool("set_track_metadata"),
    outcome: { response: { tracks: [{ id: "added", metadata: { project: "eval" } }] } },
  },
  {
    id: "sort-tracks",
    tool: tool("sort_tracks"),
    outcome: { response: { tracks: tracks.map(({ id, title }) => ({ id, title })) } },
  },
  {
    id: "export-image",
    tool: tool("export_image"),
    outcome: { response: { filename: "view.png", format: "png", width: 2000, height: 800 } },
  },
  {
    id: "list-collections",
    tool: tool("list_collections"),
    outcome: { response: { assembly: "hg38", collections: [] } },
  },
  {
    id: "find-collection-tracks",
    tool: tool("find_collection_tracks"),
    outcome: { response: { total: 0, tracks: [], fields: [] } },
  },
  {
    id: "get-collection-tracks",
    tool: tool("get_collection_tracks"),
    outcome: { response: { tracks: [] } },
  },
  {
    id: "add-collection-tracks",
    tool: tool("add_collection_tracks"),
    outcome: { response: { added: [], skipped: [] } },
  },
  {
    id: "create-collection",
    tool: tool("create_collection"),
    outcome: { response: { collection } },
  },
  {
    id: "rename-collection",
    tool: tool("rename_collection"),
    outcome: { response: { collection } },
  },
  {
    id: "save-session-tracks",
    tool: tool("save_session_tracks"),
    outcome: { response: { collection, saved: [] } },
  },
  {
    id: "copy-collection-tracks",
    tool: tool("copy_collection_tracks"),
    outcome: { response: { collection, copied: [] } },
  },
  {
    id: "move-collection-tracks",
    tool: tool("move_collection_tracks"),
    outcome: { response: { from: collection, to: collection, moved: [] } },
  },
  {
    id: "remove-tracks",
    tool: tool("remove_tracks"),
    outcome: { response: { removed: [] } },
  },
  {
    id: "remove-collection-tracks",
    tool: tool("remove_collection_tracks"),
    outcome: { response: { collections: [] } },
  },
  {
    id: "delete-collections",
    tool: tool("delete_collections"),
    outcome: { response: { deleted: [] } },
  },
  {
    id: "list-recently-deleted",
    tool: tool("list_recently_deleted"),
    outcome: { response: { assembly: "hg38", collections: [], tracks: [] } },
  },
  {
    id: "restore-recently-deleted",
    tool: tool("restore_recently_deleted"),
    outcome: { response: { collections: [] } },
  },
  { id: "take-control", tool: tool("take_control"), outcome: { response: { held: true } } },
  { id: "release-control", tool: tool("release_control"), outcome: { response: { held: false } } },
];
