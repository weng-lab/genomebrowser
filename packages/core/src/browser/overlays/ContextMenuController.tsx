import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useTheme } from "@mui/material/styles";
import {
  canTransferTrack,
  findTrackSet,
  isTrackPinned,
  isTrackSetPinned,
} from "../state/trackSets";
import {
  useContextMenuStore,
  useRegistry,
  useTrackMutationGate,
  useGenomeBrowser,
} from "../state/browserContextState";

export function ContextMenuController() {
  const theme = useTheme();
  const registry = useRegistry();
  const open = useContextMenuStore((state) => state.open);
  const trackId = useContextMenuStore((state) => state.trackId);
  const position = useContextMenuStore((state) => state.position);
  const closeContextMenu = useContextMenuStore((state) => state.closeContextMenu);
  const { useTrackStore } = useGenomeBrowser();
  const track = useTrackStore((state) => (trackId ? state.getTrack(trackId) : undefined));
  const updateTrack = useTrackStore((state) => state.updateTrack);
  const removeTrack = useTrackStore((state) => state.removeTrack);
  const { isInteractionBlocked, runTrackMutation } = useTrackMutationGate();
  const menuRef = useRef<HTMLDivElement>(null);
  const focusBeforeMenu = useRef<HTMLElement | SVGElement | null>(null);
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!open || !menu) {
      return;
    }

    const updatePosition = () => {
      const { width, height } = menu.getBoundingClientRect();
      const viewport = document.documentElement;
      menu.style.left = `${Math.max(0, Math.min(position.x, viewport.clientWidth - width))}px`;
      menu.style.top = `${Math.max(0, Math.min(position.y, viewport.clientHeight - height))}px`;
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [open, position, track]);

  useEffect(() => {
    const menu = menuRef.current;
    if (!open || !menu) {
      return;
    }

    const previouslyFocused = document.activeElement;
    focusBeforeMenu.current =
      previouslyFocused instanceof HTMLElement || previouslyFocused instanceof SVGElement
        ? previouslyFocused
        : null;
    const firstAction = menu.querySelector<HTMLButtonElement>("button:not(:disabled)");
    (firstAction ?? menu).focus();
    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node)) {
        return;
      }
      closeContextMenu();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) {
        return;
      }
      event.preventDefault();
      closeContextMenu();
    };
    const handleScroll = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) {
        return;
      }
      closeContextMenu();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("scroll", handleScroll, true);
      const returnTo = focusBeforeMenu.current;
      focusBeforeMenu.current = null;
      if (returnTo?.isConnected) {
        returnTo.focus({ preventScroll: true });
      }
    };
  }, [closeContextMenu, open]);

  if (!open || !track || !trackId) {
    return null;
  }

  let displayOptions: string[];
  try {
    displayOptions = Object.keys(registry.get(track.type).render);
  } catch {
    displayOptions = [];
  }

  const handleDisplayClick = (display: string) => {
    if (runTrackMutation(() => updateTrack(trackId, { base: { display } })).ok) {
      closeContextMenu();
    }
  };

  const handleRemoveClick = () => {
    if (runTrackMutation(() => removeTrack(trackId)).ok) {
      closeContextMenu();
    }
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label={`Actions for ${track.base.title}`}
      style={{ ...menuStyle, zIndex: theme.zIndex.modal + 1 }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === "Tab") {
          // Resume native tab navigation from the opener without restoring focus again on cleanup.
          const returnTo = focusBeforeMenu.current;
          focusBeforeMenu.current = null;
          if (returnTo?.isConnected) {
            returnTo.focus({ preventScroll: true });
          }
          closeContextMenu();
          return;
        }
        const buttons = [
          ...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
        ];
        if (!buttons.length) {
          return;
        }
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next =
          event.key === "ArrowDown"
            ? (index + 1) % buttons.length
            : event.key === "ArrowUp"
              ? (index - 1 + buttons.length) % buttons.length
              : event.key === "Home"
                ? 0
                : event.key === "End"
                  ? buttons.length - 1
                  : undefined;
        if (next !== undefined) {
          event.preventDefault();
          buttons[next]?.focus();
        }
      }}
    >
      {displayOptions.map((display) => (
        <MenuButton
          key={display}
          label={display}
          selected={track.base.display === display}
          hovered={hoveredItem === display}
          disabled={isInteractionBlocked}
          onHover={() => setHoveredItem(display)}
          onLeave={() => setHoveredItem(null)}
          onClick={() => handleDisplayClick(display)}
        />
      ))}
      {displayOptions.length > 0 && <hr style={separatorStyle} />}
      <TrackSetMenuItems
        trackId={trackId}
        disabled={isInteractionBlocked}
        onComplete={closeContextMenu}
      />
      <MenuButton
        label="remove"
        hovered={hoveredItem === "remove"}
        disabled={isInteractionBlocked}
        onHover={() => setHoveredItem("remove")}
        onLeave={() => setHoveredItem(null)}
        onClick={handleRemoveClick}
      />
    </div>
  );
}

function TrackSetMenuItems({
  trackId,
  disabled,
  onComplete,
}: {
  trackId: string;
  disabled: boolean;
  onComplete: () => void;
}) {
  const { useTrackStore } = useGenomeBrowser();
  const trackSets = useTrackStore((state) => state.trackSets);
  const pinnedIds = useTrackStore((state) => state.pinnedTrackIds);
  const move = useTrackStore((state) => state.moveTrackItem);
  const trackSet = findTrackSet(trackId, trackSets);
  const pinned = new Set(pinnedIds);
  const locked = disabled || isTrackPinned(trackId, trackSets, pinnedIds);
  const select = (trackSetId?: string) => {
    const state = useTrackStore.getState();
    const members = new Set(trackSet?.trackIds);
    const last = state.order.findLastIndex((id) => members.has(id));
    const beforeTrackId = trackSetId === undefined && trackSet ? state.order[last + 1] : undefined;
    if (move({ kind: "track", id: trackId }, { trackSetId, beforeTrackId }).ok) {
      onComplete();
    }
  };

  return (
    <>
      {trackSets
        .filter((candidate) => candidate.id !== trackSet?.id)
        .map((candidate) => (
          <MenuButton
            key={candidate.id}
            label={`Move to track set: ${candidate.title}`}
            disabled={
              locked ||
              isTrackSetPinned(candidate, pinned) ||
              !canTransferTrack(trackSet, candidate)
            }
            onClick={() => select(candidate.id)}
          />
        ))}
      {trackSet && (
        <MenuButton
          label="Remove from track set"
          disabled={locked || !canTransferTrack(trackSet, undefined)}
          onClick={() => select()}
        />
      )}
      {!!trackSets.length && <hr style={separatorStyle} />}
    </>
  );
}

function MenuButton({
  label,
  selected = false,
  hovered = false,
  disabled = false,
  onHover,
  onLeave,
  onClick,
}: {
  label: string;
  selected?: boolean;
  hovered?: boolean;
  disabled?: boolean;
  onHover?: () => void;
  onLeave?: () => void;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      style={{
        ...buttonStyle,
        background: selected ? "#d0d0d0" : hovered && !disabled ? "#f0f0f0" : "#ffffff",
        color: disabled ? "#888888" : "#000000",
        cursor: disabled ? "not-allowed" : "pointer",
      }}
      disabled={disabled}
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

const menuStyle = {
  position: "fixed",
  maxWidth: "100vw",
  maxHeight: "100vh",
  overflow: "auto",
  background: "#ffffff",
  boxShadow: "0 0 5px 0 rgba(0, 0, 0, 0.5)",
  fontSize: "12px",
} satisfies CSSProperties;

const buttonStyle = {
  fontFamily: "inherit",
  fontWeight: "inherit",
  fontStyle: "inherit",
  display: "block",
  width: "100%",
  padding: "5px",
  border: "none",
  background: "#ffffff",
  textAlign: "left",
  cursor: "pointer",
  fontSize: "12px",
} satisfies CSSProperties;

const separatorStyle = {
  border: 0,
  margin: 0,
  height: "1px",
  background: "#cccccc",
} satisfies CSSProperties;
