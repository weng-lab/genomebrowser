import { addCollectionTracks } from "./addCollectionTracks";
import { copyCollectionTracks } from "./copyCollectionTracks";
import { createCollection } from "./createCollection";
import { findCollectionTracks } from "./findCollectionTracks";
import { listCollections } from "./listCollections";
import { moveCollectionTracks } from "./moveCollectionTracks";
import { renameCollection } from "./renameCollection";
import { saveSessionTracks } from "./saveSessionTracks";

/**
 * Every collections agent command. Each runs on the server against the user's collections and
 * the Library, with or without a tab open: account commands read and change them, and a state
 * command adds their tracks to the saved session.
 */
export const collectionCommands = [
  listCollections,
  findCollectionTracks,
  addCollectionTracks,
  createCollection,
  renameCollection,
  saveSessionTracks,
  copyCollectionTracks,
  moveCollectionTracks,
] as const;

export type { CollectionsAccountApp } from "./define";
