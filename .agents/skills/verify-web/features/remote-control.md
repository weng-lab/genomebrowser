# Settings and MCP remote control

An account starts with **Allow agents to control my sessions** enabled in **Settings**. **AI Assist** shows the connection state and the current session ID. Use the same server and session as the browser. Redis must be available.

## Settings

- Narrow the window to 390 px. Look for **Account settings** above one column. At 320 px, check that the wrapped switch label clears the heading, connection status and help. Focus the switch and check that its consequence is announced once, on the switch. Under **Agent removals**, check that the heading and wrapped explanation stay separate. Check the field help for each choice. **Ask me** excludes external agents. **Allow** explains that no approval is needed and how to restore items. **Never** includes AI Assist and external agents. Under **Agent preferences**, compare the space above the explanation with the space between its wrapped lines.
- Change the switch and removal policy, then reload. Both save immediately. **Agent preferences** only changes after **Save preferences**. At 320 px, scroll to **Discard** and check that it restores the saved text. Simulate a failed save and check that the draft remains editable and the error is visible.
- Turning off remote control blocks AI Assist and external agents across sessions. You can still stop a running task and browse manually.

## What to check

- With the same session open twice, one tab runs browser tools. Close the connected tab and watch the second take over. State tools can operate without an attached tab. Try disabling remote control, reloading and saving a user edit while access stays off.
- For an external client, get a short-lived bearer token from `verify-web.mjs mcp-token` in memory. Keep it out of logs, snapshots and evidence. Use [the MCP example](../../../../apps/web/e2e/remote-control-and-agent.spec.mts) and [connection guide](../../../../apps/web/README.md#connect-an-mcp-client). Unauthenticated requests should fail. A session ID alone grants no access.
- Try `list_tracks` and `set_region`. Display text `chr1:1,001-2,000` and the numeric interval `[1000, 2000)` on chr1 describe the same locus. Compare the result with the browser and a reopened session.
- Send `set_track_metadata` or `add_tracks_from_urls` a metadata field named `__proto__` alongside a valid field. The error should name the reserved field. Check with `list_tracks` that no track changed or was added.
- Have an external client take control while a dialog is open. **Take back control** restores editing and leaves the dialog dismissed. It cannot stop the external process. Compare that with [Stop in AI Assist](agent-chat.md).
- Compare `find_collection_tracks`, `add_collection_tracks` and `save_session_tracks` with the visible collection tree and session. Inspect an image preview before downloading it.
- **Agent removals** defaults to **Ask me**. AI Assist asks before each removal and external clients cannot approve their own. Try **Never** and **Allow** with disposable data. Restore the previous preference after a live check.
