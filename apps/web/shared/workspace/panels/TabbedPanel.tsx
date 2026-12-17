import {
  DndContext,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { restrictToFirstScrollableAncestor, restrictToHorizontalAxis } from "@dnd-kit/modifiers";
import { SortableContext, horizontalListSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Add from "@mui/icons-material/Add";
import Close from "@mui/icons-material/Close";
import Box from "@mui/material/Box";
import { alpha, type Theme } from "@mui/material/styles";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import {
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
  type SyntheticEvent,
  type WheelEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { titleRowSx } from "../frame/layout";
import { onPrimaryStateSx, primarySurfaceSx, visuallyHidden } from "../../ui/theme";
import { Button } from "../../ui/Button";
import { IconButton } from "../../ui/IconButton";
import { sidePanelSizes, usePanelState } from "./panelState";
import { Resizable } from "./Resizable";
import { StripScrollbar } from "./StripScrollbar";
import { closestToPointer } from "./tabDrag";
import { TabIdProvider } from "./tabMemory";
import type { WorkspaceTab } from "../types";

type TabbedPanelProps = {
  /**
   * The page's main tab, which stays mounted while closed so it reopens as it was. Without one,
   * the page offers no tabs and the panel renders nothing.
   */
  main: WorkspaceTab | undefined;
  /**
   * What the tabs belong to. Every tab but the main one mounts again when it changes, even with
   * the same id, so it shows the new scope and reads what it remembered for that scope.
   */
  scope: string | undefined;
  /** The open tabs, in strip order. */
  shown: readonly WorkspaceTab[];
  active: WorkspaceTab | undefined;
  /** Whether the panel shows, which needs an open tab. */
  open: boolean;
  animate: boolean;
  /** The ids of the open tabs that are previews, which the next tab opened replaces. */
  previews: ReadonlySet<string>;
  onSelect: (id: string) => void;
  /** Keeps preview tab `id` open. */
  onKeep: (id: string) => void;
  onClose: (id: string) => void;
  /** Opens the launcher, or shows it if it is already open. */
  onNewTab: () => void;
  /** The ids of the open tabs the user can reorder, in strip order. */
  movable: readonly string[];
  /** Moves tab `id` to the place of tab `over`. */
  onMove: (id: string, over: string) => void;
};

/**
 * The right panel: a compact strip of closable tabs in its title row over the shown tab's
 * content. Inactive tabs shrink to their icon, so many fit in a narrow panel. Open tabs stay
 * mounted while another shows, so their state survives. A preview tab has an italic title and a
 * dashed underline, or a dotted one under its icon while it does not show, and while it shows,
 * a bar under the strip offers to keep it; double-clicking it, or Enter while it shows, does too. The user can drag the movable tabs into any order, or move
 * the focused one with Alt+Shift+Left and Right. The header's right panel toggle sits over the
 * row's right end.
 */
export function TabbedPanel({
  main,
  scope,
  shown,
  active,
  open,
  animate,
  previews,
  onSelect,
  onKeep,
  onClose,
  onNewTab,
  movable,
  onMove,
}: TabbedPanelProps) {
  const sensors = useSensors(
    useSensor(PrimaryButtonMouseSensor, mouseActivation),
    useSensor(TouchSensor, touchActivation),
  );
  const canMove = new Set(movable);
  /** What the last keyboard move did, for screen readers, as the moved tab keeps focus. */
  const [moved, setMoved] = useState("");
  const baseId = useId();
  const tabId = (id: string) => `${baseId}tab-${id}`;
  const panelId = (id: string) => `${baseId}panel-${id}`;
  const previewHintId = `${baseId}preview-hint`;
  const width = usePanelState((state) => state.rightWidth);
  const setWidth = usePanelState((state) => state.setWidth);
  const shownMain = main !== undefined && shown.includes(main);
  // Panels mount in a fixed order, not the strip's, so closing or moving a tab never moves
  // another's content in the page, which would lose its scroll position.
  const mounted = [...(main && !shownMain ? [...shown, main] : shown)].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );

  const strip = useRef<HTMLDivElement>(null);
  const panels = useRef<HTMLDivElement>(null);
  const stripHover = useLingeringHover(SCROLLBAR_LINGER_MS);

  /**
   * Closes a tab from the keyboard or its close button and focuses the tab that shows next,
   * rather than leaving focus on the page body. Closing the last tab hides the panel, and
   * hiding moves focus out of it.
   */
  const closeAndFocusNext = (id: string) => focusShownAfter(() => onClose(id));
  /** Commits `change`, then focuses the tab that shows, as the element that had focus may go. */
  const focusShownAfter = (change: () => void) => {
    flushSync(change);
    strip.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  };
  const title = (id: UniqueIdentifier) => shown.find((tab) => tab.id === id)?.title ?? "";
  /**
   * Moves a tab to the place of another, keeping focus on it if it had it: reordering can move
   * the tab's element, which drops its focus. A mouse press focuses the tab it drags.
   */
  const moveTab = (id: string, over: string) => {
    const tab = () => document.getElementById(tabId(id));
    const focused = document.activeElement !== null && document.activeElement === tab();
    flushSync(() => onMove(id, over));
    if (focused) tab()?.focus();
  };
  /** Moves a tab one place from the keyboard and says where it went. */
  const moveFromKeyboard = (id: string, step: -1 | 1) => {
    const index = movable.indexOf(id);
    const over = movable[index + step];
    if (index === -1 || over === undefined) return;
    moveTab(id, over);
    // Moving a tab left moves its neighbor's element rather than its own, so focus alone
    // would not bring its new place into view in a scrolled strip.
    document.getElementById(tabId(id))?.scrollIntoView({ block: "nearest", inline: "nearest" });
    // Cleared first, so the same move again is announced again. Places count only the tabs that
    // move, not the launcher, which stays last.
    flushSync(() => setMoved(""));
    setMoved(`Moved the ${title(id)} tab to place ${index + step + 1} of ${movable.length}.`);
  };
  // dnd-kit's own announcements name tabs by id.
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Moving the ${title(active.id)} tab.`,
    onDragOver: () => undefined,
    onDragEnd: ({ active, over }) =>
      over && over.id !== active.id
        ? `Moved the ${title(active.id)} tab to where ${title(over.id)} was.`
        : `The ${title(active.id)} tab stayed in place.`,
    onDragCancel: ({ active }) => `The ${title(active.id)} tab stayed in place.`,
  };
  const dropTab = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) moveTab(String(active.id), String(over.id));
  };
  /** Opens the launcher and moves focus to its first entry, so the keyboard can pick one. */
  const newTab = () => {
    flushSync(onNewTab);
    panels.current
      ?.querySelector<HTMLElement>('[role="tabpanel"]:not([inert]) [role="menuitem"]')
      ?.focus();
  };

  // A page with no right tabs has no right panel, so nothing can show the launcher.
  if (main === undefined) return null;
  return (
    <Resizable
      id="right-panel"
      side="right"
      open={open}
      width={width}
      onWidthChange={(width) => setWidth("right", width)}
      animate={animate}
      {...sidePanelSizes.right}
      resizeLabel="Resize right panel"
    >
      <Box
        component="aside"
        aria-label="Right panel"
        sx={{
          display: "flex",
          flexDirection: "column",
          flexGrow: 1,
          minHeight: 0,
          bgcolor: "background.paper",
        }}
      >
        <Box sx={{ ...titleRowSx({ clearRight: true }), ...primarySurfaceSx, pl: 0 }}>
          <DndContext
            sensors={sensors}
            collisionDetection={closestToPointer}
            modifiers={dragModifiers}
            accessibility={{ announcements }}
            onDragEnd={dropTab}
          >
            <SortableContext items={[...movable]} strategy={horizontalListSortingStrategy}>
              {/* The strip's scrollbar rests over the tabs, so the strip needs a box of its own. */}
              <Box
                onMouseEnter={stripHover.onMouseEnter}
                onMouseLeave={stripHover.onMouseLeave}
                // The strip is as wide as its tabs, so the new tab button follows the last one.
                sx={{
                  position: "relative",
                  display: "flex",
                  flex: "0 1 auto",
                  minWidth: 0,
                  alignSelf: "stretch",
                  // Only shows it: the track stays clear of the pointer, so a click on a tab's
                  // bottom edge still reaches the tab, and the thumb takes the pointer on hover.
                  "&:focus-within [data-strip-scrollbar]": { opacity: 1 },
                }}
              >
                <Tabs
                  ref={strip}
                  value={active?.id ?? false}
                  onChange={(_, id: string) => onSelect(id)}
                  variant="scrollable"
                  // Scroll buttons take too much of a narrow panel: a thin scrollbar shows on hover.
                  scrollButtons={false}
                  textColor="inherit"
                  aria-label="Right panel tabs"
                  // The selected tab draws its own inset underline.
                  slotProps={{ indicator: { sx: { display: "none" } } }}
                  onWheel={scrollStripSideways}
                  sx={{
                    flex: "0 1 auto",
                    minWidth: 0,
                    minHeight: 0,
                    pl: 0.5,
                    "& .MuiTabs-list": { gap: 0.25, height: "100%" },
                  }}
                >
                  {shown.map((tab) => {
                    const selected = tab === active;
                    const preview = previews.has(tab.id);
                    return (
                      <CompactTab
                        key={tab.id}
                        value={tab.id}
                        movable={canMove.has(tab.id)}
                        // Inactive tabs show only their icon, so the tooltip names them.
                        tooltip={selected ? "" : preview ? `${tab.title} (preview)` : tab.title}
                        id={tabId(tab.id)}
                        aria-controls={panelId(tab.id)}
                        {...(preview && {
                          "aria-describedby": `${previewHintId}-${selected ? "shown" : "hidden"}`,
                        })}
                        aria-keyshortcuts={tabShortcuts(canMove.has(tab.id), preview && selected)}
                        data-preview={preview || undefined}
                        icon={
                          <Box component="span" aria-hidden sx={{ display: "flex" }}>
                            {tab.icon}
                          </Box>
                        }
                        iconPosition="start"
                        // As in an editor, double-clicking a preview keeps it.
                        onDoubleClick={preview ? () => onKeep(tab.id) : undefined}
                        label={
                          <>
                            <Box
                              component="span"
                              sx={
                                selected
                                  ? [titleSx, preview && { fontStyle: "italic" }]
                                  : visuallyHidden
                              }
                            >
                              {tab.title}
                            </Box>
                            {selected && (
                              <CloseTarget
                                title={tab.title}
                                onClose={() => closeAndFocusNext(tab.id)}
                              />
                            )}
                          </>
                        }
                        onKeyDown={(event: KeyboardEvent) => {
                          // Enter selects a tab, so on the shown preview it keeps it instead.
                          if (event.key === "Enter" && selected && preview) {
                            event.preventDefault();
                            onKeep(tab.id);
                            return;
                          }
                          // Backspace too: a Mac keyboard's delete key sends it.
                          if (event.key === "Delete" || event.key === "Backspace") {
                            event.preventDefault();
                            // Holding the key closes one tab, not each tab that takes focus after
                            // it.
                            if (!event.repeat) closeAndFocusNext(tab.id);
                            return;
                          }
                          const step = moveStep(event);
                          if (step === undefined) return;
                          // Also keeps the page from scrolling sideways.
                          event.preventDefault();
                          moveFromKeyboard(tab.id, step);
                        }}
                        // A middle click closes a tab, as in an editor. Focus moves to the next
                        // tab only when the closed tab or its panel held it, so a middle click
                        // from elsewhere on the page leaves focus where it was.
                        onAuxClick={(event: MouseEvent<HTMLElement>) => {
                          if (event.button !== 1) return;
                          const holdsFocus = (element: Element | null) =>
                            element?.contains(document.activeElement) ?? false;
                          if (
                            holdsFocus(event.currentTarget) ||
                            holdsFocus(document.getElementById(panelId(tab.id)))
                          ) {
                            closeAndFocusNext(tab.id);
                          } else {
                            onClose(tab.id);
                          }
                        }}
                      />
                    );
                  })}
                </Tabs>
                <StripScrollbar strip={strip} shown={stripHover.hovered} />
              </Box>
            </SortableContext>
          </DndContext>
          <IconButton label="New tab" tooltip size="small" onClick={newTab} sx={{ ml: 0.25 }}>
            <Add sx={{ fontSize: 20 }} />
          </IconButton>
        </Box>
        {active &&
          previews.has(active.id) && (
            // The bar goes with the preview, so focus moves to the kept tab rather than the body.
            <PreviewBar onKeep={() => focusShownAfter(() => onKeep(active.id))} />
          )}
        <Box role="status" sx={visuallyHidden}>
          {moved}
        </Box>
        <PreviewHints id={previewHintId} />
        <Box ref={panels} sx={{ position: "relative", flexGrow: 1, minHeight: 0 }}>
          {mounted.map((tab) => {
            const inStrip = tab !== main || shownMain;
            const showing = tab === active;
            return (
              <Box
                key={tab.id}
                id={panelId(tab.id)}
                role={inStrip ? "tabpanel" : undefined}
                aria-labelledby={inStrip ? tabId(tab.id) : undefined}
                inert={!showing}
                // Tabs that do not show are stacked out of sight but stay laid out, so they keep
                // their scroll position and can still scroll, as the chat does to a new reply.
                sx={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  visibility: showing ? "visible" : "hidden",
                }}
              >
                <TabIdProvider key={tab === main ? "main" : scope} value={tab.id}>
                  {tab.children}
                </TabIdProvider>
              </Box>
            );
          })}
        </Box>
      </Box>
    </Resizable>
  );
}

type CompactTabProps = ComponentProps<typeof Tab> & {
  value: string;
  tooltip: string;
  /** Whether the user can drag the tab to another place in the strip. */
  movable: boolean;
};

/**
 * A tab in the compact strip: icon only until selected, then icon, title, and close button,
 * with an inset underline. `Tabs` passes its selection props through to the `Tab`. It takes
 * only dnd-kit's pointer listeners: its sortable attributes would replace the tab's role and
 * tab stop.
 */
function CompactTab({ tooltip, movable, ...props }: CompactTabProps) {
  const { setNodeRef, listeners, transform, transition, isDragging, active } = useSortable({
    id: props.value,
    // Both, as `true` alone still lets a tab be dropped on: the launcher must be neither.
    disabled: { draggable: !movable, droppable: !movable },
  });
  return (
    // No tooltip follows a tab being dragged or shows over the tabs it passes.
    <Tooltip title={active ? "" : tooltip} placement="bottom" describeChild>
      <Tab
        {...props}
        {...listeners}
        ref={setNodeRef}
        // Translate, not transform: tabs differ in width, and scaling would stretch them.
        style={{ transform: CSS.Translate.toString(transform), transition }}
        sx={[tabSx, isDragging && draggingSx]}
      />
    </Tooltip>
  );
}

/**
 * The shown tab's close button. A pointer target only, so the tab holds no control of its own:
 * the keyboard closes the focused tab with Delete, which the tab announces.
 */
function CloseTarget({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <Box
      component="span"
      aria-hidden
      title={`Close ${title}`}
      // Pressing the close target never starts moving the tab.
      onMouseDown={stopDragStart}
      onTouchStart={stopDragStart}
      onClick={(event: MouseEvent) => {
        event.stopPropagation();
        onClose();
      }}
      sx={closeSx}
    >
      <Close sx={{ fontSize: 16 }} />
    </Box>
  );
}

/**
 * How a preview tab behaves, which describes each preview tab: `${id}-shown` the shown one, which
 * tabs opened from the page replace, and `${id}-hidden` one that does not show. Hidden, so only the tabs they
 * describe read them, not someone reading through the panel.
 */
function PreviewHints({ id }: { id: string }) {
  return (
    <>
      <Box id={`${id}-shown`} hidden>
        Preview: tabs you open from the page replace it. To keep it, double-click it, or press Enter
        while it shows.
      </Box>
      <Box id={`${id}-hidden`} hidden>
        Preview: if it is selected when you open another tab from the page, that tab replaces it. To
        keep it, double-click it, or select it and press Enter or use Keep open.
      </Box>
    </>
  );
}

/**
 * Says under the strip that the shown tab is a preview, with a button that keeps it, so the user
 * finds the way to keep it without knowing to double-click.
 */
function PreviewBar({ onKeep }: { onKeep: () => void }) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        py: 0.75,
        pl: 2,
        pr: 1,
        bgcolor: "background.subtle",
        borderBottom: 1,
        borderColor: "divider",
      }}
    >
      <Typography variant="caption" color="text.secondary" sx={{ flex: 1, minWidth: 0 }}>
        Preview: tabs opened from the page replace it
      </Typography>
      <Button variant="secondary" size="small" onClick={onKeep} sx={{ flexShrink: 0 }}>
        Keep open
      </Button>
    </Box>
  );
}

/** The keys a tab answers to: `keepable` is the shown preview, which Enter keeps. */
function tabShortcuts(movable: boolean, keepable: boolean): string {
  return [
    "Delete Backspace",
    movable && "Alt+Shift+ArrowLeft Alt+Shift+ArrowRight",
    keepable && "Enter",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Alt+Shift+Left and Right (Option+Shift on a Mac) move the focused tab one place. Browsers use
 * Ctrl+Shift+PageUp and PageDown to move their own tabs, and laptop keyboards often lack those
 * keys. The tab strip's own arrow keys move focus only when no modifier is held.
 */
function moveStep(event: KeyboardEvent): -1 | 1 | undefined {
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return undefined;
  if (event.key === "ArrowLeft") return -1;
  if (event.key === "ArrowRight") return 1;
  return undefined;
}

// A dragged tab's transform would otherwise count toward the strip's scroll width. It stays
// within the strip's scroller, not the tab list: in an overflowing strip, the list is only as
// wide as the scroller and moves with its scroll, so it would hold tabs out of its right part.
const dragModifiers = [restrictToHorizontalAxis, restrictToFirstScrollableAncestor];

// A mouse press moves a tab only once dragged a few pixels, so clicking still selects it.
const mouseActivation = { activationConstraint: { distance: 4 } };

/**
 * Moves tabs with the primary mouse button only. dnd-kit's own sensor moves them with any but
 * the right button, so a middle-button drag would move a tab, then close it as its middle
 * click.
 */
class PrimaryButtonMouseSensor extends MouseSensor {
  static activators = MouseSensor.activators.map(({ eventName, handler }) => ({
    eventName,
    handler: (...args: Parameters<typeof handler>) =>
      args[0].nativeEvent.button === 0 && handler(...args),
  }));
}
// A touch moves a tab only after a long press, so a swipe still scrolls the strip.
const touchActivation = { activationConstraint: { delay: 250, tolerance: 5 } };

/**
 * Scrolls the strip sideways with a vertical mouse wheel, as the strip has no scroll buttons.
 * A sideways wheel or trackpad swipe already scrolls it.
 */
function scrollStripSideways(event: WheelEvent<HTMLDivElement>) {
  if (event.deltaY === 0 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  const scroller = event.currentTarget.querySelector<HTMLElement>(".MuiTabs-scroller");
  if (scroller) scroller.scrollLeft += event.deltaY;
}

/** How long the strip's scrollbar stays after the pointer leaves the strip. */
const SCROLLBAR_LINGER_MS = 1500;

/** Whether the pointer is over an element, staying true for `linger` ms after it leaves. */
function useLingeringHover(linger: number) {
  const [hovered, setHovered] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    hovered,
    onMouseEnter: () => {
      clearTimeout(timer.current);
      setHovered(true);
    },
    onMouseLeave: () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setHovered(false), linger);
    },
  };
}

/** Keeps a press on the close target inside a tab from starting to move the tab. */
function stopDragStart(event: SyntheticEvent) {
  event.stopPropagation();
}

/**
 * The dragged tab, over the tabs it passes. The strip's hover tint is translucent, so layer it
 * over the strip's own navy to hide them.
 */
const draggingSx = {
  zIndex: 1,
  opacity: 1,
  cursor: "grabbing",
  backgroundImage: ({ palette }: Theme) => {
    const tint = alpha(palette.primary.contrastText, 0.12);
    const surface = palette.primary.main;
    return `linear-gradient(${tint}, ${tint}), linear-gradient(${surface}, ${surface})`;
  },
} as const;

const closeSx = {
  display: "inline-flex",
  ml: 0.5,
  p: 0.25,
  borderRadius: "50%",
  cursor: "pointer",
  // The strip's own buttons get this tint from its navy surface; this target is not a button.
  "&:hover": onPrimaryStateSx,
} as const;

const titleSx = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" } as const;

const tabSx = {
  minHeight: 0,
  minWidth: 0,
  maxWidth: 220,
  py: 0,
  px: 1.25,
  textTransform: "none",
  typography: "body2",
  flexWrap: "nowrap",
  whiteSpace: "nowrap",
  opacity: 0.72,
  "&:hover": { opacity: 1 },
  "& .MuiTab-icon": { m: 0, "& svg": { fontSize: 18 } },
  // A preview's underline is dashed while it shows, and dotted under its icon while it does not,
  // as kept tabs have none then.
  "&[data-preview]:not(.Mui-selected)::after": {
    content: '""',
    position: "absolute",
    left: 9,
    right: 9,
    bottom: 5,
    height: 2,
    backgroundImage: "repeating-linear-gradient(90deg, currentColor 0 3px, transparent 3px 5px)",
  },
  "&[data-preview].Mui-selected::after": {
    bgcolor: "transparent",
    backgroundImage: ({ palette }: Theme) =>
      `repeating-linear-gradient(90deg, ${palette.secondary.light} 0 6px, transparent 6px 10px)`,
  },
  "&.Mui-selected": {
    opacity: 1,
    fontWeight: 500,
    pl: 1.5,
    pr: 0.5,
    "& .MuiTab-icon": { mr: 1 },
    "&::after": {
      content: '""',
      position: "absolute",
      left: 10,
      right: 10,
      bottom: 0,
      height: 3,
      borderRadius: "3px 3px 0 0",
      bgcolor: "secondary.light",
    },
  },
} as const;
