"use client";

import SwapHoriz from "@mui/icons-material/SwapHoriz";
import Divider from "@mui/material/Divider";
import ListSubheader from "@mui/material/ListSubheader";
import type { AnyTrackInstance } from "@weng-lab/genomebrowser";
import { useState, type ReactNode } from "react";
import { MenuAction, MenuSurface } from "../../../shared/ui/ActionMenu";
import { ColorDot } from "../../../shared/ui/ColorDot";
import { IconButton, type IconButtonProps } from "../../../shared/ui/IconButton";
import { useCollections } from "../CollectionsProvider";
import { addOneLabel, type SessionTracks } from "../sessionTracks";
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

/** How the button of one state looks, such as a check on a track the session shows. */
type ButtonLook = Pick<IconButtonProps, "tone" | "sx"> & { icon: ReactNode };

/**
 * A track's button for the open session. It adds the track, removes the version the session
 * shows, or opens the `VersionMenu` of another version. It's one button whichever it does, so it
 * keeps the keyboard's focus as the track goes from one to the next, or gets it back from the
 * menu. Where an element around it has a tooltip, render the menu outside that element, as the
 * pointer moving to a menu inside it wouldn't close the tooltip.
 */
export function SessionButton({
  row,
  session,
  blocked,
  looks,
  tooltip = false,
  menuOpen,
  onOpenMenu,
  onRemove,
}: Pick<VersionMenuProps, "row" | "session" | "onRemove"> & {
  /** Why a track can't be added now, if it can't, as `addOneLabel` says. */
  blocked: { label: string; disabled: boolean };
  /** The buttons of a track to add and of one to remove. */
  looks: { add: ButtonLook; remove: ButtonLook };
  /** Shows what the button does in a tooltip of its own. */
  tooltip?: boolean;
  menuOpen: boolean;
  onOpenMenu: (anchor: HTMLElement) => void;
}) {
  const { inSession, title } = row;
  let button: ButtonLook & Pick<IconButtonProps, "label" | "onClick"> & { hint?: string };
  let disabled = session.locked;
  if (inSession?.state === "other") {
    button = {
      icon: <SwapHoriz fontSize="small" />,
      tone: "primary",
      label: versionLabel(inSession, ` of ${title}`),
      hint: versionLabel(inSession),
      onClick: (event) => onOpenMenu(event.currentTarget),
    };
  } else if (inSession?.state === "this") {
    button = {
      ...looks.remove,
      label: `Remove ${title} from the session`,
      onClick: () => onRemove([row]),
    };
  } else {
    disabled = blocked.disabled;
    button = {
      ...looks.add,
      label: `Add ${title} to the session`,
      onClick: () => session.add([row]),
    };
  }
  const { icon, label, hint = label, ...props } = button;
  return (
    <IconButton
      {...props}
      size="small"
      label={disabled ? blocked.label : label}
      tooltip={tooltip && !disabled ? hint : undefined}
      disabled={disabled}
      {...(inSession?.state === "other" && { "aria-haspopup": "menu", "aria-expanded": menuOpen })}
    >
      {icon}
    </IconButton>
  );
}

/**
 * What a row's open `VersionMenu` opens from, or null. The menu closes when the session no longer
 * shows another version, however that came about, so it doesn't open by itself if one is back.
 */
export function useVersionMenu({ inSession }: TrackRow) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (anchor !== null && inSession?.state !== "other") setAnchor(null);
  return [anchor, setAnchor] as const;
}

const list = new Intl.ListFormat("en-US");

/** Says that the session shows another version, and how it differs. */
const versionLabel = (
  { tracks, differing }: Extract<InSession, { state: "other" }>,
  ofTrack = "",
) =>
  tracks.length > 1
    ? `The session shows ${tracks.length} other versions${ofTrack}`
    : `The session shows another version${ofTrack}: different ${list.format(differing[0])}`;

/**
 * The versions of a track the session shows, as the menu lists them to choose from: each one's
 * name and color there, and how it differs from the row. Those that would read the same also say
 * which of the session's tracks they are.
 */
function versionChoices(
  { tracks, differing }: Extract<InSession, { state: "other" }>,
  sessionTracks: readonly AnyTrackInstance[],
) {
  const choices = tracks.map((track, index) => ({
    track,
    title: track.base.title,
    color: entryColor(entryFromTrack(track))?.toUpperCase() ?? null,
    note: `Different ${list.format(differing[index])}`,
  }));
  const text = ({ title, color, note }: (typeof choices)[number]) =>
    JSON.stringify([title, color, note]);
  const alike = Map.groupBy(choices, text);
  return choices.map((choice) =>
    alike.get(text(choice))!.length === 1
      ? choice
      : {
          ...choice,
          note: `${choice.note} · Track ${sessionTracks.indexOf(choice.track) + 1} of ${sessionTracks.length}`,
        },
  );
}

/**
 * What to do about a track the session shows another version of: switch the session's to this one,
 * save the session's over this one, in a collection that can change, add this one too, or remove
 * the session's. With several in the session, it lists them to choose from. If an agent takes
 * control while it's open, only saving stays, as that changes the collection.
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
  const versions =
    row.inSession?.state === "other" ? versionChoices(row.inSession, session.tracks) : [];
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
  const choices = (
    heading: string,
    choose: (track: AnyTrackInstance) => void,
    disabled = false,
  ) => [
    <ListSubheader key={heading} sx={{ lineHeight: 2.5, bgcolor: "transparent" }}>
      {heading}
    </ListSubheader>,
    ...versions.map(({ track, title, color, note }) => {
      const named = color === null ? title : `${title}, ${color}`;
      return (
        <MenuAction
          key={`${heading} ${track.base.id}`}
          icon={<ColorDot color={color} size={12} />}
          label={title}
          description={note}
          // The dot shows the color alone, and the heading can't take focus.
          accessibleLabel={`${named}, ${note}: ${heading}`}
          disabled={disabled}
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
      {versions.length === 1
        ? [
            <MenuAction
              key="switch"
              label="Switch to this version"
              disabled={session.locked}
              onClick={() => switchTo(versions[0].track)}
            />,
            add,
            save && (
              <MenuAction
                key="save"
                label="Save the session’s version here"
                onClick={() => save(versions[0].track)}
              />
            ),
            <Divider key="divider" />,
          ]
        : [
            ...choices("Switch a session track to this version", switchTo, session.locked),
            ...(save ? choices("Save a session track’s version here", save) : []),
            add,
          ]}
      <MenuAction
        label={
          versions.length === 1 ? "Remove from session" : `Remove ${versions.length} from session`
        }
        disabled={session.locked}
        onClick={() => onRemove([row])}
      />
    </MenuSurface>
  );
}
