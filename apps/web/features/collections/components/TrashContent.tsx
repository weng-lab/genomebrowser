"use client";

import DeleteForeverOutlined from "@mui/icons-material/DeleteForeverOutlined";
import RestoreOutlined from "@mui/icons-material/RestoreOutlined";
import Box from "@mui/material/Box";
import LinearProgress from "@mui/material/LinearProgress";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { Button } from "../../../shared/ui/Button";
import { ConfirmDialog } from "../../../shared/ui/ConfirmDialog";
import { EmptyState } from "../../../shared/ui/EmptyState";
import { IconButton } from "../../../shared/ui/IconButton";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { visuallyHidden } from "../../../shared/ui/theme";
import { useCollections } from "../CollectionsProvider";
import type { TrashItems } from "../collectionsStore";
import { trashDays, type Trash } from "../schema";
import { searchWords } from "../search";
import type { CollectionsView } from "../views";
import { ViewHeader } from "./CollectionContent";

/** One deleted collection or track, as the list shows it. */
type Entry = {
  key: string;
  items: TrashItems;
  name: string;
  /** What it is: a collection and how many tracks come back with it, or a track and its collection. */
  detail: string;
  deletedAt: Date;
};

const day = 24 * 60 * 60 * 1000;
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/**
 * Recently deleted: the user's deleted collections and tracks, newest first, each with Restore and
 * Delete forever. They wait here for `trashDays` days, counting toward the account's limits.
 */
export function TrashContent({ onSelect }: { onSelect: (view: CollectionsView) => void }) {
  const load = useCollections((state) => state.load);
  const loadTrash = useCollections((state) => state.loadTrash);
  const trash = useCollections((state) => state.trash);
  const deleteForever = useCollections((state) => state.deleteForever);
  const [search, setSearch] = useState("");
  // What Delete forever asks about, kept while the question fades out so its words hold.
  const [forever, setForever] = useState<{
    title: string;
    text: string;
    items: TrashItems;
    open: boolean;
  }>();

  // The tree lists the user's collections, which a restore adds to.
  useEffect(() => void load(), [load]);
  useEffect(() => void loadTrash(), [loadTrash]);

  const entries = trash.status === "ready" ? trashEntries(trash.trash) : [];
  const words = searchWords(search);
  // Every word must appear in its name or what it is, as in the page's other searches.
  const shown = entries.filter(({ name, detail }) => {
    const text = `${name} ${detail}`.toLocaleLowerCase("en-US");
    return words.every((word) => text.includes(word));
  });
  const all = {
    collectionIds: entries.flatMap(({ items }) => items.collectionIds ?? []),
    trackIds: entries.flatMap(({ items }) => items.trackIds ?? []),
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 360 }}>
      <ViewHeader
        title={[{ label: "My collections", view: { kind: "mine" } }, { label: "Recently deleted" }]}
        onNavigate={onSelect}
        menu={null}
        search={search}
        onSearch={setSearch}
        tools={null}
        actions={
          <Button
            variant="danger-outline"
            startIcon={<DeleteForeverOutlined />}
            disabled={entries.length === 0}
            onClick={() =>
              setForever({
                title: "Delete everything in Recently deleted forever?",
                text: `${count(entries.length, "item")} will be deleted for good. This can’t be undone.`,
                items: all,
                open: true,
              })
            }
          >
            Delete all forever
          </Button>
        }
      />
      <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 1.5 }}>
        Deleted collections and tracks stay here for {trashDays} days, then they’re deleted for
        good. Until then they count toward your storage.
      </Typography>
      <Box sx={{ flexGrow: 1, minHeight: 0, overflowY: "auto", px: 2, pb: 2 }}>
        {trash.status === "failed" ? (
          <InlineAlert severity="error" actionLabel="Try again" onAction={() => void loadTrash()}>
            Couldn’t load Recently deleted. Check your connection and try again.
          </InlineAlert>
        ) : trash.status !== "ready" ? (
          <LinearProgress aria-label="Loading Recently deleted" />
        ) : (
          <TrashList
            entries={shown}
            searching={search !== ""}
            onDeleteForever={({ name, items }) =>
              setForever({
                title: `Delete ${name} forever?`,
                text: "It will be deleted for good. This can’t be undone.",
                items,
                open: true,
              })
            }
          />
        )}
      </Box>
      <ConfirmDialog
        open={forever?.open === true}
        title={forever?.title ?? ""}
        text={forever?.text ?? ""}
        confirmLabel="Delete forever"
        tone="danger"
        onConfirm={() => {
          // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
          if (forever) void deleteForever(forever.items);
          setForever(forever && { ...forever, open: false });
        }}
        onClose={() => setForever(forever && { ...forever, open: false })}
      />
    </Box>
  );
}

/** The deleted items shown, each with Restore and Delete forever, or why there are none. */
function TrashList({
  entries,
  searching,
  onDeleteForever,
}: {
  entries: readonly Entry[];
  searching: boolean;
  onDeleteForever: (entry: Entry) => void;
}) {
  const restore = useCollections((state) => state.restore);
  // When the list first showed, from which each item's days count.
  const [now] = useState(Date.now);
  if (entries.length === 0)
    return (
      <EmptyState
        title={searching ? "Nothing matches that search." : "Nothing deleted"}
        description={
          searching ? undefined : "Collections and tracks you delete wait here before they’re gone."
        }
      />
    );
  return (
    <Table size="small" aria-label="Recently deleted">
      <TableHead>
        <TableRow>
          <TableCell>Name</TableCell>
          <TableCell>What</TableCell>
          <TableCell>Deleted</TableCell>
          <TableCell align="right">
            <Box component="span" sx={visuallyHidden}>
              Actions
            </Box>
          </TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {entries.map((entry) => (
          <TableRow key={entry.key}>
            <TableCell>{entry.name}</TableCell>
            <TableCell>{entry.detail}</TableCell>
            <TableCell>{deletedWhen(entry.deletedAt, now)}</TableCell>
            <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
              <Button
                variant="ghost"
                size="small"
                startIcon={<RestoreOutlined />}
                aria-label={`Restore ${entry.name}`}
                onClick={() => void restore(entry.items)}
              >
                Restore
              </Button>
              <IconButton
                label={`Delete ${entry.name} forever`}
                tone="danger"
                onClick={() => onDeleteForever(entry)}
              >
                <DeleteForeverOutlined fontSize="small" />
              </IconButton>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** The deleted collections and tracks as one list, newest first. */
function trashEntries({ collections, tracks }: Trash): Entry[] {
  return [
    ...collections.map(({ id, name, trackCount, isDefault, deletedAt }) => ({
      key: `collection:${id}`,
      items: { collectionIds: [id] },
      name,
      detail: `${isDefault ? "Default collection" : "Collection"} · ${count(trackCount, "track")}`,
      deletedAt,
    })),
    ...tracks.map(({ id, entry, collectionName, deletedAt }) => ({
      key: `track:${id}`,
      items: { trackIds: [id] },
      name: entry.base.title,
      detail: `Track from ${collectionName}`,
      deletedAt,
    })),
  ].toSorted((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime());
}

/** When an item was deleted and how long until it's purged, as "3 days ago · 27 days left". */
function deletedWhen(deletedAt: Date, now: number) {
  const ago = Math.max(0, Math.floor((now - deletedAt.getTime()) / day));
  const left = Math.max(0, trashDays - ago);
  return `${ago === 0 ? "Today" : `${count(ago, "day")} ago`} · ${left === 0 ? "purged soon" : `${count(left, "day")} left`}`;
}
