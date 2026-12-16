import { addCollectionTracks } from "./addCollectionTracks";
import { findCollectionTracks } from "./findCollectionTracks";
import { listCollections } from "./listCollections";

/**
 * Every collections agent command: account commands run on the server against the user's
 * collections and the Library, and browser commands relay to the attached browser tab.
 */
export const collectionCommands = [
  listCollections,
  findCollectionTracks,
  addCollectionTracks,
] as const;

export type { CollectionsAccountApp, CollectionsTabApp } from "./define";
