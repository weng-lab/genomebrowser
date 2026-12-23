import Box from "@mui/material/Box";
import { useState } from "react";
import type { MockSet, MockTrack } from "./data";

// MOCKUP ONLY: pieces the table, panel, and dialog mockups share.

export const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/**
 * One row's piece of the bracket beside a set's tracks, as the browser draws it beside a set. The
 * parent positions it, and the pieces of neighboring rows join into one.
 */
export function BracketPiece({ first, last }: { first: boolean; last: boolean }) {
  return (
    <Box
      aria-hidden
      sx={{
        position: "absolute",
        left: 0,
        width: 8,
        top: first ? 9 : -1,
        bottom: last ? 9 : 0,
        color: "text.secondary",
        borderLeft: "1.5px solid",
        ...(first && { borderTop: "1.5px solid" }),
        ...(last && { borderBottom: "1.5px solid" }),
      }}
    />
  );
}

/** The bracket at the size of an icon, for a tag that names a track's set. */
export function BracketIcon() {
  return (
    <Box
      component="svg"
      viewBox="0 0 8 14"
      aria-hidden
      sx={{ width: 7, height: 12, flexShrink: 0 }}
    >
      <path d="M7 1H1V13H7" fill="none" stroke="currentColor" strokeWidth={1.5} />
    </Box>
  );
}

/** Tracks in order, with each set in one piece where its first track is. */
export type Block = { set?: MockSet; tracks: MockTrack[] };
export function blocksOf(tracks: readonly MockTrack[], sets: readonly MockSet[]): Block[] {
  const blocks: Block[] = [];
  const bySet = new Map<string, Block>();
  for (const track of tracks) {
    const set = sets.find(({ id }) => id === track.setId);
    const held = set && bySet.get(set.id);
    if (held) held.tracks.push(track);
    else {
      const block = { set, tracks: [track] };
      blocks.push(block);
      if (set) bySet.set(set.id, block);
    }
  }
  return blocks;
}

/**
 * A stand-in for the open session: which tracks it has, and which sets. It follows the proposed
 * rule: two or more tracks of a set added together stay a set, a track joins its set if the
 * session has it, and a track added alone otherwise stays alone.
 */
export function useMockSession(sets: readonly MockSet[], initial: readonly string[] = []) {
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set(initial));
  // Each set the session has, with the tracks in it.
  const [shownSets, setShownSets] = useState<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
  const [notice, setNotice] = useState<{ id: string; message: string }>();
  const say = (message: string) => setNotice({ id: crypto.randomUUID(), message });

  function add(tracks: readonly MockTrack[]) {
    const adding = tracks.filter(({ id }) => !shown.has(id));
    if (adding.length === 0) return;
    const grouped = blocksOf(adding, sets).filter(
      ({ set, tracks: members }) => set && (members.length > 1 || shownSets.has(set.id)),
    );
    setShown(new Set([...shown, ...adding.map(({ id }) => id)]));
    const nextSets = new Map(shownSets);
    for (const { set, tracks: members } of grouped)
      nextSets.set(
        set!.id,
        new Set([...(shownSets.get(set!.id) ?? []), ...members.map(({ id }) => id)]),
      );
    setShownSets(nextSets);
    const what = adding.length === 1 ? adding[0].title : counted(adding.length, "track");
    const how = grouped.map(({ set, tracks: members }) =>
      shownSets.has(set!.id)
        ? `${members.length} joined the set “${set!.title}”`
        : `${members.length} as the set “${set!.title}”`,
    );
    const alone = adding.length === 1 && adding[0].setId && how.length === 0 ? " on its own" : "";
    say(`Added ${what} to the session${alone}${how.length > 0 ? `: ${how.join(", ")}` : ""}`);
  }
  function remove(tracks: readonly MockTrack[]) {
    const left = new Set(shown);
    for (const { id } of tracks) left.delete(id);
    setShown(left);
    // A set left with one track ungroups, as in the app.
    const kept = [...shownSets].map(
      ([id, members]) => [id, new Set([...members].filter((track) => left.has(track)))] as const,
    );
    setShownSets(new Map(kept.filter(([, members]) => members.size > 1)));
    say(
      `Removed ${tracks.length === 1 ? tracks[0].title : counted(tracks.length, "track")} from the session`,
    );
  }
  return { shown, add, remove, say, notice, dismiss: () => setNotice(undefined) };
}
export type MockSession = ReturnType<typeof useMockSession>;
