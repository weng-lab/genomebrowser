import Add from "@mui/icons-material/Add";
import Check from "@mui/icons-material/Check";
import KeyboardArrowDown from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowRight from "@mui/icons-material/KeyboardArrowRight";
import LayersRounded from "@mui/icons-material/LayersRounded";
import PlaylistAdd from "@mui/icons-material/PlaylistAdd";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Collapse from "@mui/material/Collapse";
import Typography from "@mui/material/Typography";
import { useState, type ReactNode } from "react";
import { IconButton } from "../../shared/ui/IconButton";
import { StatusSnackbar } from "../../shared/ui/StatusSnackbar";
import { tokens } from "../../shared/ui/tokens";
import { conservation, gnomad, k562, type MockCollection, type MockTrack } from "./data";
import { blocksOf, BracketPiece, counted, useMockSession, type MockSession } from "./parts";

// MOCKUP ONLY: the browser's Tracks panel cards with track sets, drawn as PanelCollectionCard is.

const radius = tokens.radius.button;
const boxSx = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
  width: 30,
  height: 30,
} as const;
const lineSx = {
  textBoxTrim: "none",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

export function SetPanelCards() {
  const collections = [k562, gnomad, conservation];
  const session = useMockSession(
    collections.flatMap(({ sets }) => sets),
    ["polr2a"],
  );
  return (
    <Box sx={{ width: 320, display: "flex", flexDirection: "column", gap: 1, p: 1.5 }}>
      {collections.map((collection, index) => (
        <Card key={collection.name} collection={collection} session={session} opened={index < 2} />
      ))}
      <StatusSnackbar
        id={session.notice?.id}
        message={session.notice?.message ?? ""}
        onClose={session.dismiss}
      />
    </Box>
  );
}

function Card({
  collection: { name, tracks, sets },
  session,
  opened,
}: {
  collection: MockCollection;
  session: MockSession;
  opened: boolean;
}) {
  const [open, setOpen] = useState(opened);
  const blocks = blocksOf(tracks, sets);
  // A collection that is one set says so itself, and lists its tracks without a row for the set.
  const whole = blocks.length === 1 && blocks[0].set !== undefined;
  const shown = tracks.filter(({ id }) => session.shown.has(id)).length;
  const detail = [
    counted(tracks.length, "track"),
    ...(whole ? ["track set"] : []),
    ...(shown > 0 ? [`${shown} in session`] : []),
  ].join(" · ");
  return (
    <Box
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: radius,
        overflow: "hidden",
        bgcolor: "background.default",
      }}
    >
      <Header
        open={open}
        onToggle={() => setOpen(!open)}
        icon={<LayersRounded sx={{ fontSize: 16 }} />}
        name={name}
        detail={detail}
        action={
          <AddTracks tracks={tracks} name={whole ? `the set ${name}` : name} session={session} />
        }
      />
      <Collapse in={open} unmountOnExit>
        <Box sx={{ pl: 1.75, pr: 0.5, pb: 0.5 }}>
          {whole ? (
            <Members tracks={tracks} session={session} />
          ) : (
            <Box sx={{ borderLeft: 1, borderColor: "divider", pl: 0.5 }}>
              {blocks.map(({ set, tracks: members }) =>
                set ? (
                  <PanelSet key={set.id} name={set.title} tracks={members} session={session} />
                ) : (
                  <Item key={members[0].id} track={members[0]} session={session} />
                ),
              )}
            </Box>
          )}
        </Box>
      </Collapse>
    </Box>
  );
}

/** A set in a card: a row like a track's that opens to its tracks. */
function PanelSet({
  name,
  tracks,
  session,
}: {
  name: string;
  tracks: readonly MockTrack[];
  session: MockSession;
}) {
  const [open, setOpen] = useState(true);
  return (
    <Box>
      <Header
        dense
        open={open}
        onToggle={() => setOpen(!open)}
        name={name}
        detail={counted(tracks.length, "track")}
        action={<AddTracks tracks={tracks} name={`the set ${name}`} session={session} />}
      />
      <Collapse in={open} unmountOnExit>
        <Box sx={{ pl: 1.75 }}>
          <Members tracks={tracks} session={session} />
        </Box>
      </Collapse>
    </Box>
  );
}

const Members = ({ tracks, session }: { tracks: readonly MockTrack[]; session: MockSession }) =>
  tracks.map((track, index) => (
    <Box key={track.id} sx={{ position: "relative", pl: 1.5 }}>
      <BracketPiece first={index === 0} last={index === tracks.length - 1} />
      <Item track={track} session={session} />
    </Box>
  ));

function Header({
  dense = false,
  open,
  onToggle,
  icon,
  name,
  detail,
  action,
}: {
  dense?: boolean;
  open: boolean;
  onToggle: () => void;
  icon?: ReactNode;
  name: string;
  detail: string;
  action: ReactNode;
}) {
  const Chevron = open ? KeyboardArrowDown : KeyboardArrowRight;
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: dense ? "center" : "flex-start",
        gap: 0.5,
        minHeight: dense ? 40 : 48,
        pl: dense ? 0 : 0.25,
        pr: 0.5,
        borderRadius: dense ? radius : 0,
        "&:hover": { bgcolor: "action.hover" },
      }}
    >
      <ButtonBase
        aria-expanded={open}
        onClick={onToggle}
        sx={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          alignItems: dense ? "center" : "flex-start",
          justifyContent: "flex-start",
          gap: dense ? 0 : 0.5,
          textAlign: "left",
        }}
      >
        <Box sx={boxSx}>
          <Chevron fontSize="small" />
        </Box>
        {icon && <Box sx={{ ...boxSx, width: 16 }}>{icon}</Box>}
        {dense ? (
          <>
            <Typography variant="body2" sx={{ ...lineSx, fontWeight: 600 }} title={name}>
              {name}
            </Typography>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ textBoxTrim: "none", flexShrink: 0, mx: 0.75 }}
            >
              {detail}
            </Typography>
          </>
        ) : (
          <Box sx={{ flex: 1, minWidth: 0, py: "5px" }}>
            <Typography variant="body2" sx={lineSx}>
              {name}
            </Typography>
            <Typography variant="caption" component="p" color="text.secondary" sx={lineSx}>
              {detail}
            </Typography>
          </Box>
        )}
      </ButtonBase>
      {action}
    </Box>
  );
}

function AddTracks({
  tracks,
  name,
  session,
}: {
  tracks: readonly MockTrack[];
  name: string;
  session: MockSession;
}) {
  const label = `Add ${name} to the session`;
  if (tracks.every(({ id }) => session.shown.has(id)))
    return (
      <Box title="The session shows every track" sx={boxSx}>
        <Check fontSize="small" color="primary" />
      </Box>
    );
  return (
    <IconButton size="small" tone="primary" label={label} onClick={() => session.add(tracks)}>
      <PlaylistAdd fontSize="small" />
    </IconButton>
  );
}

function Item({ track, session }: { track: MockTrack; session: MockSession }) {
  const shown = session.shown.has(track.id);
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.25,
        minHeight: 40,
        pl: 0.25,
        pr: 0.5,
        borderRadius: radius,
        "&:hover": { bgcolor: "action.hover" },
      }}
    >
      <Typography variant="body2" sx={{ ...lineSx, flex: 1, px: 0.5 }}>
        {track.title}
      </Typography>
      <IconButton
        size="small"
        tone="primary"
        label={
          shown ? `Remove ${track.title} from the session` : `Add ${track.title} to the session`
        }
        onClick={() => (shown ? session.remove([track]) : session.add([track]))}
      >
        {shown ? <Check fontSize="small" /> : <Add fontSize="small" />}
      </IconButton>
    </Box>
  );
}
