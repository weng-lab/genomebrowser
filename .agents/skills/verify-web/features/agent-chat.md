# Agent chat, preferences, and control

Agent chat lets a signed-in user ask the integrated agent in the browser's `AI Assist` panel to work on the open session, stop it, and start a clean conversation. The agent can hold control of the browser during a workflow of several steps, and the user can give it standing preferences in Settings.

## Sub-features

- `chat-send` sends a message from `Message the agent` with `Send` (or Enter), shows it under `You` in the `Agent conversation` log, and shows the agent's reply and tool steps under `Agent`.
- `chat-stop` shows `Stop` and `Working…` while a run is in progress; `Stop` ends the run and keeps changes already applied.
- `chat-tab` shows the chat as the `AI Assist` tab in the right panel's tab strip, opened from the title row's `AI Assist` button or the launcher. Tabs that are not shown appear as their icon only, named in a tooltip; the shown tab has its title and a close `×`, named `Close AI Assist` in its tooltip. The `×` is for the pointer only and is not in the accessibility tree: the keyboard closes the focused tab with Delete or Backspace. Closing removes the tab from the strip but keeps the conversation and any run going; the `AI Assist` button in the title row opens it again as it was. When the tabs do not fit, the strip scrolls sideways (mouse wheel, trackpad, or a thin scrollbar drawn over the bottom of the tabs, without moving them, that shows while the pointer is over the strip and fades a moment after it leaves; drag it to scroll); it has no scroll arrows. The strip ends in a `New tab` button that opens the `New tab` launcher, headed `Open a tab`, listing every tab the panel offers; choosing one opens it in the launcher's place. Closing the last tab leaves the launcher, and closing the launcher hides the panel. Dragging a tab along the strip (after a long press on a touch screen) puts it in any order, and `Alt+Shift+ArrowLeft` / `Alt+Shift+ArrowRight` (Option+Shift on a Mac) move the focused tab one place; the launcher stays last. Each session keeps its open tabs, their order, the shown tab, and whether the panel shows in this browser: a reload or switching back to the session restores them, and a session never opened in this browser starts with only `AI Assist` (if it was open) or the `New tab` launcher. The right panel's width also survives a reload.
- `chat-thread` keeps one conversation per session: it reappears after a reload, and `New conversation` (shown only when no run is in progress) starts it clean.
- `chat-switch-warning` asks `Your agent is still working. Switching sessions will stop it.` before opening another session during a run.
- `control-lock` dims the browser and right panel tabs that change the session, such as `Sort tracks` (AI Assist stays usable), and shows `The agent has control of the browser while it works.` with `Stop` while the agent holds control; an external MCP client's hold shows `Take back control` instead.
- `agent-preferences` saves the `Preferences` text under `Agent preferences` in `/settings` (up to 1,000 characters, with `Save` and `Discard`).

## How to get to it (user POV)

- On `/browser/<id>`, the right panel starts hidden. Click the `AI Assist` button at the right end of the title row to open the `AI Assist` tab. The toggle at the window's far right (`Show right panel` or `Hide right panel`) and `Ctrl+Alt+B` show or hide the whole right panel and keep its tabs; showing it with no tab open shows the launcher. The message box is enabled once the tab reads `Connected.`.
- Click `Settings` in the navigation rail (or visit `/settings`) and find `Agent preferences`.

## Driving it with verify-web

Preconditions:

- `@weng-lab/web` is healthy (`verify-web.mjs doctor` passes with `mode: "signed-in"`) and reports `redis` `ok: true`. Without Redis the panel never connects; report the chat as blocked by Redis.
- The agent has model access: `AI_GATEWAY_API_KEY` or a provider key in `apps/web/.env.local`. Without it, a sent message ends in an error alert; report the chat as blocked by model access rather than as a product failure.
- A session is open at `/browser/<id>`, Remote Control is on, and `AI Assist` reads `Connected. MCP tools called with sessionId "<id>" run in this tab.`.

- **Send a message.** Fill `Message the agent` (`verify-web.mjs browser find label "Message the agent" fill "Go to chr12:53,385,000-53,400,000"`), click `Send`, and wait for `Working…` to disappear. The `Agent conversation` log shows the message under `You`, a tool step, and a reply under `Agent`. The toolbar should show exactly `chr12:53,385,000-53,400,000` (15,001 bp).
- **Stop a run.** Send a request of several steps, click `Stop` while `Working…` shows, and confirm the run ends, the input re-enables, and changes made before Stop remain.
- **Close and reopen the tab.** Send a message, close the tab (focus the `AI Assist` tab and press Delete, or click its `×`, `[title="Close AI Assist"]`) while `Working…` shows, then click the title row's `AI Assist` button, which is pressed while the tab shows. The tab returns with the same log, and the run either still shows `Working…` or has finished with its reply.
- **Restore tabs per session.** With `AI Assist`, `Sort tracks`, and `Download image` open and reordered, select `Sort tracks` and drag the right panel wider. Reload: the panel shows again with the same tabs in the same order, `Sort tracks` selected, at the same width. Switch to another session: its own tabs show (only `AI Assist` or the `New tab` launcher if it was never opened here). Switch back and confirm the first session's tabs return. Hide the panel, reload, and confirm it stays hidden until shown, with its tabs kept.
- **Reorder tabs.** With `AI Assist` open, click `Sort tracks` and `Download` in the toolbar so the strip reads `AI Assist`, `Sort tracks`, `Download image`. Focus `Download image` and press `Alt+Shift+ArrowLeft` twice (`verify-web.mjs browser press Alt+Shift+ArrowLeft`); it moves to the front and keeps focus, and the shown tab does not change. Drag a tab past its neighbor and confirm the strip reorders without selecting the dragged tab, while the open tabs keep their state (an unsent message, a chosen sort).
- **Keep the thread.** Reload (`verify-web.mjs browser reload`) and confirm the earlier messages reappear. Click `New conversation` and confirm the log is empty.
- **Save preferences.** On `/settings`, fill `Preferences`, click `Save`, wait for `Saved`, reload, and confirm the text remains. Clear it and save again to restore the default.
- **Proof.** Record a short video of a send and its reply (`verify-web.mjs record start agent-chat/send` … `record stop`), and screenshot the dimmed browser with its control banner if the agent took control.

## Gotchas

- Each message calls the real model and costs tokens. Keep verification prompts short and few.
- Agent preferences belong to the account, not the session. Restore them to empty after verification.
- `New conversation` permanently ends the session's thread; messages before it are gone.
- While the agent holds control, the browser and its toolbar are inert, so clicks there do nothing. Use the banner's `Stop` or wait for the run to end.
