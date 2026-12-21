import { addCollectionTracks } from "./addCollectionTracks";
import { findCollectionTracks } from "./findCollectionTracks";
import { listCollections } from "./listCollections";

/**
 * Every collections agent command. Each runs on the server against the user's collections and
 * the Library, with or without a tab open: account commands read them, and a state command adds
 * their tracks to the saved session.
 */
export const collectionCommands = [
  listCollections,
  findCollectionTracks,
  addCollectionTracks,
] as const;

export type { CollectionsAccountApp } from "./define";
