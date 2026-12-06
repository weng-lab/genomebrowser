"use client";

import type { GenomeBrowserStores } from "@weng-lab/genomebrowser";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { AgentControlBoundary } from "../../../features/agent/components/AgentControlBoundary";
import { useAgentControl } from "../../../features/agent/RemoteControlProvider";
import { BrowserView } from "../../../features/browser/components/BrowserView";
import { useSession } from "../../../features/sessions/SessionProvider";

/** The open session's browser, or why none is shown. `sessionId` is the session in the URL. */
export function BrowserSessionView({ sessionId }: { sessionId?: string }) {
  const id = useSession((session) => session.active?.id);
  const stores = useSession((session) => session.active?.stores);
  return (
    <Box>
      <SessionAlert />
      {stores ? (
        <AgentControlBoundary banner>
          <ControlledBrowser key={id} stores={stores} />
        </AgentControlBoundary>
      ) : (
        <NoSession sessionId={sessionId} />
      )}
    </Box>
  );
}

function ControlledBrowser({ stores }: { stores: GenomeBrowserStores }) {
  const { held } = useAgentControl();
  return <BrowserView stores={stores} locked={held} />;
}

function SessionAlert() {
  const error = useSession((session) => session.error);
  const unsaveable = useSession(
    (session) => session.saveStatus === "failed" || session.saveStatus === "conflict",
  );
  const conflict = useSession((session) => session.saveStatus === "conflict");
  const overwrite = useSession((session) => session.overwrite);
  const close = useSession((session) => session.close);
  if (!error && !unsaveable) return null;
  return (
    <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 1 }}>
      {error && (
        <Typography role="alert" variant="body2" color="error">
          {error}
        </Typography>
      )}
      {conflict && (
        <Button size="small" color="error" onClick={() => void overwrite()}>
          Save over it
        </Button>
      )}
      {unsaveable && (
        <Button size="small" color="error" onClick={() => void close({ discard: true })}>
          Close without saving
        </Button>
      )}
    </Box>
  );
}

function NoSession({ sessionId }: { sessionId?: string }) {
  const status = useSession((session) => session.status);
  const opening = useSession((session) => session.pending?.operation === "open");
  const failed = useSession((session) => session.error !== undefined);
  const open = useSession((session) => session.open);
  let message = "Open a recent session or create one from the menu beside the title.";
  if (status === "signed-out") message = "Sign in to open and save sessions.";
  else if (opening || (sessionId && !failed)) message = "Opening session…";
  else if (status === "loading") message = "Loading sessions…";
  return (
    <Box component="output" sx={{ display: "block", p: 2 }}>
      <Typography variant="body2" color="text.secondary">
        {message}
      </Typography>
      {sessionId && failed && !opening && status !== "signed-out" && (
        <Button size="small" sx={{ mt: 1 }} onClick={() => void open(sessionId)}>
          Try again
        </Button>
      )}
    </Box>
  );
}
