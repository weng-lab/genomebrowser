"use client";

import type { GenomeBrowserStores } from "@weng-lab/genomebrowser";
import { AgentControlBoundary } from "../../../features/mcp/components/AgentControlBoundary";
import { useAgentControl } from "../../../features/mcp/RemoteControlProvider";
import { BrowserView } from "../../../features/browser/components/BrowserView";
import { useSession } from "../../../features/sessions/SessionProvider";
import { Button } from "../../../shared/ui/Button";
import { StatusMessage } from "../../../shared/ui/StatusMessage";

/** The open session's browser, or why none is shown. `sessionId` is the session in the URL. */
export function BrowserSessionView({ sessionId }: { sessionId?: string }) {
  const id = useSession((session) => session.active?.id);
  const stores = useSession((session) => session.active?.stores);
  return stores ? (
    <AgentControlBoundary banner>
      <ControlledBrowser key={id} stores={stores} />
    </AgentControlBoundary>
  ) : (
    <NoSession sessionId={sessionId} />
  );
}

function ControlledBrowser({ stores }: { stores: GenomeBrowserStores }) {
  const { held } = useAgentControl();
  return <BrowserView stores={stores} locked={held} />;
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
    <StatusMessage
      message={message}
      sx={{ p: 2 }}
      action={
        sessionId &&
        failed &&
        !opening &&
        status !== "signed-out" && (
          <Button size="small" onClick={() => void open(sessionId)}>
            Try again
          </Button>
        )
      }
    />
  );
}
