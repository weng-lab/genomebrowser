# Settings and MCP remote control

Signed-in users can allow or disable agent control in `/settings` and check connection status in the browser's `AI Assist` panel. With remote control enabled, an authorized MCP client can inspect tracks and navigate a saved session even when no tab is open.

## Sub-features

- `settings-toggle` disables and re-enables `Allow agents to control my open session` on `/settings` and persists the preference across reloads.
- `agent-panel-status` shows `Connected. MCP tools called with sessionId "<id>" run in this tab.` when enabled with an open session, or `Remote control is off. Turn it on in Settings.` when disabled.
- `mcp-auth-reject` rejects unauthenticated `/api/mcp` requests with HTTP 401.
- `mcp-roundtrip` reads the saved tracks with `list_tracks` or moves every open tab of the session with `set_region`. It accepts the one-based coordinates shown in the toolbar as text or a zero-based, half-open region object.
- `mcp-collections` lets an MCP client look through the user's collections and the Library for the open session's assembly and add tracks from them. `list_collections` lists the user's collections (the default collection last), then the Library's by group; `find_collection_tracks` searches one collection or all of them by words and metadata values, returning a page of tracks and each metadata field's values; `add_collection_tracks` adds tracks by the IDs it returned, on the server with or without a tab open (open tabs show them), below the session's own, skipping files the session already shows or an earlier track of the call has. Library tracks go in with their data source fixed, and both tracks of `UCSC` › `NCBI RefSeq` together go in as one `NCBI RefSeq` track set, as from the Collections page, even beside other tracks of the same call.

## How to get to it (user POV)

- Click `Settings` at the bottom of the left navigation rail (or visit `/settings`) and toggle `Allow agents to control my open session`.
- On `/browser/<id>`, the right panel starts hidden; click the title row's `AI Assist` button to view the `AI Assist` tab. That button shows or hides it; `Control+Option+B` on macOS (`Ctrl+Alt+B` on Windows/Linux) or the far-right `Show right panel` / `Hide right panel` toggle (whose tooltip names each platform's keys) shows or hides the whole right panel.
- Connect an MCP client to `http://localhost:<port>/api/mcp` with `Authorization: Bearer <clerk-session-token>` and the open session's `sessionId` from `/browser/<id>`.

## Driving it with verify-web

Preconditions:

- `@weng-lab/web` is healthy (`verify-web.mjs doctor` passes with `mode: "signed-in"`).
- `verify-web.mjs doctor` reports `redis` `ok: true` (`PONG`). If Redis is unreachable, report `agent-panel-status` (`Connected`) and `mcp-roundtrip` as blocked by Redis rather than skipping silently.
- A session is open at `/browser/<id>` (capture `<id>` from `verify-web.mjs browser get url`).

- **Confirm unauthenticated MCP rejection.** From the shell, probe `/api/mcp` without a token: `curl -sS -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3099/api/mcp -H "Content-Type: application/json" -d '{}'`. Output must be `401`.
- **Confirm default connected status in AI Assist.** With a session open at `/browser/<id>` (new accounts start with Remote Control enabled), click the title row's `AI Assist` button and wait for `verify-web.mjs browser wait --text "Connected. MCP tools called with sessionId"`. The panel displays the active session's ID.
- **Run an MCP round-trip.** Obtain a short-lived Bearer token in memory (`TOKEN="$(.agents/skills/verify-web/scripts/verify-web.mjs mcp-token)"`). Send JSON-RPC `tools/call` requests to `http://localhost:3099/api/mcp` with `Accept: application/json, text/event-stream`, `Content-Type: application/json`, and `Authorization: Bearer $TOKEN`. Include the open session's `sessionId` in each call. Confirm `list_tracks` returns the open session's tracks.
- **Navigate by display text.** Call `set_region` with `"region":"chr12:53,385,000-53,400,000"`. Confirm the reply gives `start: 53384999`, `end: 53400000`, and `clamped: false`. The toolbar should show `chr12:53,385,000-53,400,000` immediately and after `verify-web.mjs browser reload`.
- **Check the coordinate convention.** Call `set_region` with `"region":{"chromosome":"chr1","start":1000,"end":2000}`. The toolbar should show `chr1:1,001-2,000`. A call with `"region":"chr1 100 200"` should fail and leave the toolbar unchanged.
- **Find and add collection tracks over MCP.** With the same token, call `list_collections` (the Library's `ENCODE` › `Liver` is `encode-liver`), then `find_collection_tracks` with `{ "collectionId": "encode-liver", "metadata": { "Assay": "ChIP-seq", "Target": "H3K27ac" } }`, and confirm the reply's `fields` list `Biosample` values with counts. Call `add_collection_tracks` with two of the returned track IDs and the starter `gencode-genes::gencode-50-basic`: the reply lists the two as `added` and the GENCODE track as `skipped`, and the live browser shows the two new tracks at the bottom. Close the tab and call it again with another of the returned IDs: it still succeeds, and reopening the session shows that track too. On the Collections page (`Library` › `ENCODE` › `Liver`), their rows' `In session` toggles show checks.
- **Toggle Remote Control off and verify persistence.** Click `Settings` in the navigation rail (`verify-web.mjs browser find role link click --name "Settings" --exact`). Wait for the switch `Allow agents to control my open session` to finish loading, click it off (`verify-web.mjs browser find role switch click --name "Allow agents to control my open session"`), wait for `Off`, reload (`verify-web.mjs browser reload`), and confirm the switch remains unchecked. Return to `Browser` (`verify-web.mjs browser find role link click --name "Browser" --exact`) and confirm `AI Assist` reads `Remote control is off. Turn it on in Settings.`.
- **Restore default setting.** Return to `/settings` and toggle `Allow agents to control my open session` back on so subsequent verification runs start from the account default.
- **Proof.** Capture screenshots of the connected `AI Assist` panel, the browser after the MCP `set_region` command, the browser after `add_collection_tracks`, and `/settings` toggled off: `verify-web.mjs screenshot remote-control/connected`, `verify-web.mjs screenshot remote-control/after-mcp`, `verify-web.mjs screenshot remote-control/collection-tracks`, and `verify-web.mjs screenshot remote-control/settings-off`. Never save `$TOKEN` into any proof artifact or log.

## Gotchas

- New accounts start with Remote Control enabled (`Allow agents to control my open session` checked). The right panel starts hidden, but `AI Assist` holds the session's connection before its tab is opened.
- Always send MCP requests to the same verification server port that hosts the open browser tab so the command reaches that tab's connection.
- Only one tab per session ID holds the agent connection, which AI Assist chat and browser-only tools (`export_image`, `add_tracks_from_urls`, `take_control`, `release_control`) need; another tab of the same session stays at `Connecting… If this session is open in another tab, close that tab…`. State tools (`set_region`, `list_tracks`, `sort_tracks`, `set_track_metadata`, `add_collection_tracks`) run on the server whether or not a tab is open, and every open tab of the session shows their result; so do the collection reads (`list_collections`, `find_collection_tracks`). `add_tracks_from_urls` replies only after the session has saved the new tracks, so a state tool called right after it (such as `set_track_metadata` on a new track) finds them; if the session cannot save them it replies `NOT_SAVED`.
- The Remote Control preference belongs to the signed-in account, not the session. Restore it to the default (`on`) if you toggle it off during verification.
- Never log or commit the output of `verify-web.mjs mcp-token`.
