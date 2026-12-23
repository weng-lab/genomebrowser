"use client";

import SwapHoriz from "@mui/icons-material/SwapHoriz";
import Divider from "@mui/material/Divider";
import ListSubheader from "@mui/material/ListSubheader";
import type { AnyTrackInstance } from "@weng-lab/genomebrowser";
import { useState } from "react";
import { MenuAction, MenuSurface } from "../../../shared/ui/ActionMenu";
import { ColorDot } from "../../../shared/ui/ColorDot";
import { IconButton } from "../../../shared/ui/IconButton";
import { useCollections } from "../CollectionsProvider";
import { addOneLabel, lockedLabel, type SessionTracks } from "../sessionTracks";
import { entryColor } from "../trackEdits";
import { entryFromTrack } from "../trackEntry";
import { entryWithVersion, type InSession } from "../trackVersions";
import type { TrackRow } from "../views";

type VersionMenuProps = {
  row: TrackRow;
  session: SessionTracks;
  /** The user's collection the track is in, whose version can change; the Library's have none. */
  collectionId: string | undefined;
  /** Remove the row from the session, asking first when that takes several tracks. */
  onRemove: (rows: TrackRow[]) => void;
};

/** Marks a track the session shows another version of, with the menu of what to do about it. */
export function VersionControl(props: VersionMenuProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <VersionMark {...props} open={anchor !== null} onOpen={setAnchor} tooltip />
      <VersionMenu {...props} anchor={anchor} onClose={() => setAnchor(null)} />
    </>
  );
}

/**
 * The button of a track the session shows another version of, which opens its `VersionMenu`. Where
 * an element around the button has a tooltip, render the menu outside that element, as the pointer
 * moving to a menu inside it wouldn't close the tooltip.
 */
export function VersionMark({
  row,
  session: { locked },
  open,
  onOpen,
  tooltip = false,
}: Pick<VersionMenuProps, "row" | "session"> & {
  open: boolean;
  onOpen: (anchor: HTMLElement) => void;
  /** Shows how the versions differ in a tooltip of its own. */
  tooltip?: boolean;
}) {
  if (row.inSession?.state !== "other") return null;
  return (
    <IconButton
      size="small"
      tone="primary"
      label={locked ? lockedLabel : versionLabel(row.inSession, ` of ${row.title}`)}
      tooltip={tooltip && !locked ? versionLabel(row.inSession) : undefined}
      disabled={locked}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <SwapHoriz fontSize="small" />
    </IconButton>
  );
}

const list = new Intl.ListFormat("en-US");

/** Says that the session shows another version, and how it differs. */
const versionLabel = (
  { tracks, differing }: Extract<InSession, { state: "other" }>,
  ofTrack = "",
) =>
  tracks.length > 1
    ? `The session shows ${tracks.length} other versions${ofTrack}`
    : `The session shows another version${ofTrack}: different ${list.format(differing)}`;

/**
 * What to do about a track the session shows another version of: switch the session's to this one,
 * save the session's over this one, in a collection that can change, add this one too, or remove
 * the session's. With several in the session, it lists them to choose from, by their names and
 * colors there.
 */
export function VersionMenu({
  row,
  session,
  collectionId,
  onRemove,
  anchor,
  placement,
  onClose,
}: VersionMenuProps & {
  anchor: HTMLElement | null;
  placement?: "below" | "side";
  onClose: () => void;
}) {
  const editTracks = useCollections((state) => state.editTracks);
  const tracks = row.inSession?.state === "other" ? row.inSession.tracks : [];
  const blocked = addOneLabel(session);
  const switchTo = ({ base }: AnyTrackInstance) => session.switchTo([{ row, trackId: base.id }]);
  const save =
    collectionId === undefined
      ? undefined
      : (track: AnyTrackInstance) =>
          editTracks(collectionId, [row.id], (entry) => entryWithVersion(entry, track));
  const add = (
    <MenuAction
      key="add"
      label={blocked.disabled ? blocked.label : "Add as another track"}
      disabled={blocked.disabled}
      onClick={() => session.addAnother(row)}
    />
  );
  const choices = (heading: string, choose: (track: AnyTrackInstance) => void) => [
    <ListSubheader key={heading} sx={{ lineHeight: 2.5, bgcolor: "transparent" }}>
      {heading}
    </ListSubheader>,
    ...tracks.map((track) => {
      const { title } = track.base;
      const color = entryColor(entryFromTrack(track)) ?? null;
      const named = color === null ? title : `${title}, ${color.toUpperCase()}`;
      return (
        <MenuAction
          key={`${heading} ${track.base.id}`}
          icon={<ColorDot color={color} size={12} />}
          label={title}
          // Versions often share a name, and the heading can't take focus.
          accessibleLabel={`${named}: ${heading}`}
          onClick={() => choose(track)}
        />
      );
    }),
    <Divider key={`${heading} divider`} />,
  ];
  return (
    <MenuSurface
      anchor={anchor}
      open={anchor !== null}
      onClose={onClose}
      label={`Versions of ${row.title}`}
      placement={placement}
    >
      {tracks.length === 1
        ? [
            <MenuAction
              key="switch"
              label="Switch to this version"
              onClick={() => switchTo(tracks[0])}
            />,
            add,
            save && (
              <MenuAction
                key="save"
                label="Save the session’s version here"
                onClick={() => save(tracks[0])}
              />
            ),
            <Divider key="divider" />,
          ]
        : [
            ...choices("Switch a session track to this version", switchTo),
            ...(save ? choices("Save a session track’s version here", save) : []),
            add,
          ]}
      <MenuAction
        label={tracks.length === 1 ? "Remove from session" : `Remove ${tracks.length} from session`}
        onClick={() => onRemove([row])}
      />
    </MenuSurface>
  );
}
