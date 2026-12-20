import { addCollectionTracks } from "./addCollectionTracks";
import { copyCollectionTracks } from "./copyCollectionTracks";
import { createCollection } from "./createCollection";
import { deleteCollections } from "./deleteCollections";
import { findCollectionTracks } from "./findCollectionTracks";
import { getCollectionTracks } from "./getCollectionTracks";
import { listCollections } from "./listCollections";
import { listRecentlyDeleted } from "./listRecentlyDeleted";
import { moveCollectionTracks } from "./moveCollectionTracks";
import { removeCollectionTracks } from "./removeCollectionTracks";
import { renameCollection } from "./renameCollection";
import { restoreRecentlyDeleted } from "./restoreRecentlyDeleted";
import { saveSessionTracks } from "./saveSessionTracks";

/**
 * Every collections agent command. Each runs on the server against the user's collections and
 * the Library, with or without a tab open: account commands read and change them, and a state
 * command adds their tracks to the saved session. Removals go to Recently deleted, and the
 * account's Agent removals setting decides whether they run.
 */
export const collectionCommands = [
  listCollections,
  findCollectionTracks,
  getCollectionTracks,
  addCollectionTracks,
  createCollection,
  renameCollection,
  saveSessionTracks,
  copyCollectionTracks,
  moveCollectionTracks,
  removeCollectionTracks,
  deleteCollections,
  listRecentlyDeleted,
  restoreRecentlyDeleted,
] as const;

export type { CollectionsAccountApp } from "./define";
