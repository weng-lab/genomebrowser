---
name: verify-web
description: Drive, screenshot, record, and verify @weng-lab/web (the Next.js genome browser workspace and its Storybook design system) like a real user. Use whenever verifying UI or behavior changes in apps/web, capturing before/after screenshots or videos for PRs and bug reports, testing sessions/browser/regions/custom-tracks/remote-control/agent-chat flows live, or diagnosing visual/interactive regressions.
---

# Verify `@weng-lab/web`

Drive the real Next.js application (`@weng-lab/web`) through an isolated `agent-browser` session backed by local PostgreSQL, Redis, and a dedicated Clerk dev test account (`verify-web+clerk_test@example.com`). Read the [feature map](features/README.md) before driving a feature.

This skill complements static verification ([verify](../../../docs/contributing/verify.md)): use `pnpm format` and `pnpm verify` for code checks (`pnpm run doctor` is optional for manual React diagnostics), and `verify-web` to prove live UI and interactive behavior with screenshots, recordings, ARIA snapshots, and persistence checks.

## Prerequisites & installing `agent-browser`

Before launching, make sure these are ready (from the repository root):

- `apps/web/.env.local` has `DATABASE_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, and `CLERK_SECRET_KEY` configured for the Clerk dev instance (see [apps/web/README.md](../../../apps/web/README.md)).
- PostgreSQL (`127.0.0.1:5432`) is running (`pnpm web db:start` if Docker is available; otherwise verify it is already listening). Redis (`127.0.0.1:6379`) is needed only for Remote Control / `/api/mcp`.
- `agent-browser` is installed on `PATH`, and `ffmpeg` is on `PATH` for video recording.

If `agent-browser` (or `ffmpeg` when capturing video) is missing on the user's machine, **do not silently skip live verification**—prompt the user to install it with:

```sh
# Install agent-browser (pick one) and download Chrome
npm install -g agent-browser     # or: brew install agent-browser / cargo install agent-browser
agent-browser install

# Required for video recording (.mp4 / .webm)
brew install ffmpeg              # macOS (or: sudo apt install ffmpeg on Debian/Ubuntu)

# Verify the installation and recording encoders
agent-browser doctor
```

If the user prefers not to install it right now, stop live capture and state that exact blocker in the PR's `## Evidence` section.

## Launch

Launch an authenticated verification instance (runs `pnpm web db:migrate` so an empty database is ready, starts Next.js on `http://localhost:3099` with an isolated Redis namespace, creates or finds the dedicated Clerk test user `verify-web+clerk_test@example.com`, signs in via a Clerk Backend API sign-in token, and lands on `/browser` at `1440x900`):

```sh
.agents/skills/verify-web/scripts/verify-web.mjs launch
```

Ready signal: the command prints JSON containing `runId`, `baseUrl`, `browserSession`, `clerkUserId`, and `evidenceDir` and exits `0`. By then, `http://localhost:<port>/browser` has returned HTTP 200, the Clerk session is hydrated, and the `Account` button is present in the sidebar.

Other launch modes:

- **Signed-out flows:** `.agents/skills/verify-web/scripts/verify-web.mjs launch --signed-out` (opens `/browser` without signing in and waits for `Sign in to open and save sessions.`).
- **Storybook (`apps/web/shared/ui` without DB or Clerk):** `.agents/skills/verify-web/scripts/verify-web.mjs launch --design` (starts Storybook at `http://localhost:6009` and waits for the explorer tree and preview iframe).
- **Custom port, viewport, or run ID:** `--port 3098 --viewport 1280x800 --run-id my-check` (override the Clerk test user with `GB_VERIFY_CLERK_USER_ID` or `GB_VERIFY_CLERK_EMAIL`).

Isolation rules:

- Always connect through `localhost`, never `127.0.0.1` — Clerk rejects `127.0.0.1` request URLs.
- `launch` refuses to start if the chosen port is already occupied. Do not double-drive a user's running `pnpm dev` server.
- Next.js holds `apps/web/.next/dev/lock` per checkout, so only one `next dev` process can run in the same checkout at a time. Run verification serially in one checkout, or use a separate worktree.
- The local `genomebrowser` Postgres database is reused, isolated by user identity (`verify-web+clerk_test@example.com`). `launch` records any pre-existing sessions for that user so `cleanup` deletes only sessions created during the run.

## Doctor

Run one read-only check before driving a feature and whenever anything looks off (unexpected redirect, blank panel, stalled save):

```sh
.agents/skills/verify-web/scripts/verify-web.mjs doctor
```

`doctor` verifies:

1. The server PID started by this run is still alive (`server_pid`).
2. `<baseUrl>/browser` (or `<baseUrl>` in `--design` mode) responds HTTP 200 (`http_ready`).
3. PostgreSQL is reachable (`postgres`), and reports whether Redis answers `PING` (`redis`, advisory unless testing Remote Control / MCP).
4. Current `git rev-parse --short HEAD` matches the revision at launch (`git_head`).
5. The isolated `agent-browser` session is alive on `<baseUrl>` (`browser_session`).
6. `/api/sessions` returns HTTP 200 when `signed-in`, or HTTP 401 when `signed-out` (`auth`).
7. `ffmpeg` is on `PATH` (`ffmpeg`, advisory; required for video recording).

If `doctor` fails, do not keep driving. Inspect `/tmp/gb-verify-<runId>/server.log`, run `cleanup`, fix the cause, and re-launch.

## Drive

Run all browser interactions through the helper's `browser` subcommand so every call targets this run's isolated `agent-browser` session:

```sh
.agents/skills/verify-web/scripts/verify-web.mjs browser snapshot -i
.agents/skills/verify-web/scripts/verify-web.mjs browser find role button click --name "Sessions" --exact
.agents/skills/verify-web/scripts/verify-web.mjs browser find role button click --name "Add custom tracks"
.agents/skills/verify-web/scripts/verify-web.mjs browser find label "Name" fill "Demo session"
.agents/skills/verify-web/scripts/verify-web.mjs browser wait --text "All changes saved"
.agents/skills/verify-web/scripts/verify-web.mjs browser errors
.agents/skills/verify-web/scripts/verify-web.mjs browser console
```

Driving rules:

- Prefer ARIA roles and accessible names (`find role ... --name ...`), `find label` / `find placeholder`, or `@ref` handles from a fresh `snapshot -i` over CSS selectors, DOM order, or pixel coordinates.
- Omit `--exact` on standard text buttons (MUI applies uppercase text-transform and prepends a leading space for leading icons, e.g., `"CREATE"`, `" Sort tracks"`, `" NEW SESSION"`). Use `--exact` for icon-button `aria-label`s like `"Sessions"` or `"Actions for session <name>"`.
- Wait on observable UI state rather than fixed sleeps: wait for `All changes saved` after mutations, wait for `!document.querySelector('[role="progressbar"], svg animateTransform[type="rotate"]')` before capturing track screenshots or triggering image exports, and wait for the URL to contain `/browser/` after creating or opening a session.
- [Wait for MUI menus and popovers](#wait-for-mui-menus-and-popovers) to finish opening before clicking inside them.
- Use the mapped recipes in [features/README.md](features/README.md) rather than inventing shortcuts. Never mutate internal app state directly or hit test-only shortcuts to prove a user-facing change.
- For `/api/mcp` remote-control verification, fetch a short-lived Clerk Bearer token from the active browser session with `verify-web.mjs mcp-token` (never write the token to evidence files or logs).

### Wait for MUI menus and popovers

Dry runs execute steps back to back. If `find … click` measures a menu item while the menu is growing, the click can land on the row above it. Wait for full opacity and scale before the first click inside. Use the same wait when recording to preserve the animation.

```json
[
  ["find", "role", "button", "click", "--name", "Session menu", "--exact"],
  [
    "wait",
    "--fn",
    "(() => { const p = document.querySelector('.MuiPopover-root:not([aria-hidden=true]) .MuiPopover-paper'); if (!p) return false; const s = getComputedStyle(p); return s.opacity === '1' && (s.transform === 'none' || s.transform === 'matrix(1, 0, 0, 1, 0, 0)'); })()"
  ],
  ["find", "role", "button", "click", "--name", "All sessions"]
]
```

For interactive driving, pass the same expression to `verify-web.mjs browser wait --fn`. For a submenu, repeat the wait with a selector specific to the new menu so an open parent cannot satisfy it.

## Evidence

Proof artifacts are stored under `/tmp/gb-verify-evidence/<runId>/` — outside the runtime scratch directory (`/tmp/gb-verify-<runId>/`) so `cleanup` never deletes them.

Capture commands:

```sh
# PNG screenshot (prints absolute path)
.agents/skills/verify-web/scripts/verify-web.mjs screenshot sessions/created
.agents/skills/verify-web/scripts/verify-web.mjs screenshot browser/full-view --full

# Interactive ARIA snapshot (.aria.txt)
.agents/skills/verify-web/scripts/verify-web.mjs snapshot sessions/created

# Deterministic dry run + user-paced video recording (.mp4 + .contact-sheet.png)
.agents/skills/verify-web/scripts/verify-web.mjs replay /tmp/gb-demo.json
.agents/skills/verify-web/scripts/verify-web.mjs replay /tmp/gb-demo.json --record regions/group-flow

# Manual video recording (prefer `replay --record` for PR demos)
.agents/skills/verify-web/scripts/verify-web.mjs record start regions/group-flow
# ... drive the steps ...
.agents/skills/verify-web/scripts/verify-web.mjs record stop

# List captured artifacts for the active run
.agents/skills/verify-web/scripts/verify-web.mjs evidence
```

### Recording clean PR videos (dry run -> deterministic replay)

Never record a PR demo by sending one interactive `browser` command per agent turn—each turn inserts multi-second LLM pauses that make the video slow and awkward to watch. Instead, run a **dry run first**, then replay the exact flow in one `batch` call:

1. **Explore & verify interactively first.** Drive the feature using `verify-web.mjs browser ...` to confirm exact accessible names, transitions, persistence after reload, and zero `browser errors`.
2. **Reset to the clean starting state** (signed in, target session/panel ready—do not record sign-in or setup) and write a JSON array of `agent-browser` commands (for example `/tmp/gb-verify-<runId>/demo.json`):

   ```json
   [
     ["find", "role", "button", "click", "--name", "Add custom tracks"],
     ["wait", "--text", "Review"],
     ["find", "label", "URLs, track lines, or spreadsheet cells", "fill", "..."],
     ["find", "role", "button", "click", "--name", "Review"],
     ["wait", "--text", "Add 2 tracks"],
     ["find", "role", "button", "click", "--name", "Add 2 tracks"],
     ["wait", "--text", "All changes saved"]
   ]
   ```

   Use `click <sel> --human` / `drag <src> <dst> --human` for eased cursor movement. Wait on real UI state (`wait --text`, `wait --fn`, `wait --url`), including the [menu opening wait](#wait-for-mui-menus-and-popovers).

   **Visible typing.** `find` supports only `click`, `fill`, `check`, `hover`, and `text` (read text). `find … type` fails. Use `fill` to replace a value or paste a long URL or table. To show keystrokes in the empty New session form, use either approach below.

   - Pass a CSS selector or fresh `@ref` directly to `type`, as in `["type", "input[placeholder='New session']", "Enhancer scan"]`.
   - Click the field to focus it. `keyboard type` sends keystrokes to the focused element.
     ```json
     [
       ["find", "role", "textbox", "click", "--name", "Session name"],
       ["keyboard", "type", "Enhancer scan"]
     ]
     ```

3. **Dry-run the script without recording:**
   ```sh
   .agents/skills/verify-web/scripts/verify-web.mjs replay /tmp/gb-verify-<runId>/demo.json
   ```
   Confirm it exits `0` cleanly and fast. Reset the starting state if the dry run mutated it.
4. **Record the deterministic take:**
   ```sh
   .agents/skills/verify-web/scripts/verify-web.mjs replay /tmp/gb-verify-<runId>/demo.json --record add-tracks/table-flow
   ```
   `replay --record` executes the whole script in a single `agent-browser batch --bail` invocation (zero agent pauses), automatically adds natural pacing (`--pace 450` ms between transitions, `--end-pause 900` ms hold on the final state, override with `--pace 0` for manual control), renders an animated pointer (`--cursor`), saves a GitHub-ready `.mp4`, and writes a `<name>.contact-sheet.png` strip of distinct frames.
5. **Inspect `<name>.contact-sheet.png`** for a clean start, each transition, and the expected final state without blank frames or clipped dialogs. The sheet samples distinct frames and can skip a notice entirely. If a notice is the only visible result, wait for its text in the replay (e.g. `["wait", "--text", "Deleted Copy of Enhancer scan"]`) and check the video itself before [attaching it](../github-contribution/SKILL.md#attaching-media).

   From the recording's directory, extract a frame while the notice should be visible. Substitute your MP4 filename and timestamp in seconds.

   ```sh
   ffmpeg -ss 2.6 -i undo.mp4 -frames:v 1 -update 1 notice.png
   ```

   Inspect the PNG for the message and any expected actions, such as `Undo`. If the frame misses them, try nearby timestamps or play the clip. Re-record if the result is missing or too brief to read. Keep PR demos focused (~10–25 s).

Proof standards (aligned with [docs/contributing/verify.md](../../../docs/contributing/verify.md)):

- **Exercise the real user path:** click real controls, fill real forms, and wait for real saves/renders.
- **Capture action and resulting state:** for visual adjustments or bug fixes, capture before and after screenshots. For interactive or multi-step flows, capture a deterministic `.mp4` recording via `replay --record`.
- **Verify side effects independently:** after saving or mutating a session, region, or setting, reload the page or reopen it from a second view (the Sessions panel, another route, or `GET /api/sessions`) and confirm the persisted state matches.
- **Check runtime health:** run `verify-web.mjs browser errors` before finishing and report any unexpected console or page errors.
- **Report skipped or blocked paths honestly:** if a precondition (such as missing `agent-browser`, Redis for Remote Control, or external track host reachability) is unmet, report the attempted command and exact unmet precondition rather than weakening the check.

## Cleanup

Always run cleanup at the end of a run — including after failed iterations — so no server process, port, browser daemon, or stray verification session is left behind:

```sh
.agents/skills/verify-web/scripts/verify-web.mjs cleanup
```

What `cleanup` does:

1. Calls `DELETE /api/sessions/<id>` for every session created during this run (pass `--all-verify-sessions` to clear orphaned sessions from earlier crashed runs of the verify test user). Never touches any other user's sessions.
2. Closes only this run's `agent-browser` session (`--session gb-verify-<runId>`).
3. Sends `SIGTERM` (then `SIGKILL` after 5s) only to the process group started by `launch`. Never kills by process name.
4. Deletes `/tmp/gb-verify-<runId>/` runtime scratch state.
5. **Preserves `/tmp/gb-verify-evidence/<runId>/`** and prints the surviving artifact paths and byte sizes. Confirm your proof files appear in that output.

## Helpers

All commands live in [scripts/verify-web.mjs](scripts/verify-web.mjs) (executable Node.js ESM, zero extra dependencies):

| Command                                                                                                                                       | Purpose                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `launch [--port <n>] [--run-id <id>] [--signed-out] [--design] [--skip-migrate] [--viewport <WxH>]`                                           | Run migrations (unless `--design` or `--skip-migrate`), start the app on `localhost`, open an isolated `agent-browser` session, and sign in via Clerk dev token. |
| `doctor [--run-id <id>]`                                                                                                                      | Read-only check of PID, HTTP readiness, Postgres/Redis, `git HEAD`, browser session, and auth state.                                                             |
| `browser [--run-id <id>] [--] <args...>`                                                                                                      | Forward any `agent-browser` command to this run's isolated session.                                                                                              |
| `screenshot [--run-id <id>] <name> [--full] [--annotate]`                                                                                     | Save a PNG screenshot to `/tmp/gb-verify-evidence/<runId>/<name>.png`.                                                                                           |
| `snapshot [--run-id <id>] <name> [--full]`                                                                                                    | Save an ARIA tree snapshot to `/tmp/gb-verify-evidence/<runId>/<name>.aria.txt`.                                                                                 |
| `record [--run-id <id>] start\|restart <name> [--fps <n>] [--cursor \| --no-cursor] [--contact-sheet] [--format mp4\|webm] \| stop`           | Start, restart, or stop a video recording (`.mp4` with animated cursor by default) in `/tmp/gb-verify-evidence/<runId>/`.                                        |
| `replay [--run-id <id>] <script.json \| -> [--record <name>] [--pace <ms>] [--end-pause <ms>] [--fps <n>] [--no-cursor] [--no-contact-sheet]` | Deterministically run a JSON list of `agent-browser` commands in one batch: dry run by default, or user-paced `.mp4` + contact-sheet recording with `--record`.  |
| `mcp-token [--run-id <id>]`                                                                                                                   | Print a short-lived Clerk Bearer token from the active browser session for `/api/mcp`.                                                                           |
| `evidence [--run-id <id>]`                                                                                                                    | List all proof artifacts captured in the current run's evidence directory.                                                                                       |
| `cleanup [--run-id <id>] [--all-verify-sessions]`                                                                                             | Delete verification sessions created during the run, close the browser, stop the server, delete scratch state, and keep evidence.                                |

## Feature map & upkeep

Read [features/README.md](features/README.md) for baseline preconditions, driving conventions, and per-feature verification recipes.

Keep this skill aligned with the **product**, not internal code:

- **Update automatically with product changes:** whenever a user-facing feature in `@weng-lab/web` is added, changed, or removed, update the matching file in `features/` (and `features/README.md`) in the same change. Describe what users see and do, not implementation details.
- **Suggest GitHub issues for feedback:** whenever you hit a failure, hurdle, flaky wait, awkward flow, or missing harness capability while driving the app, check open issues first and suggest filing a GitHub issue (with the `agent-dx` label for harness/agent friction, following [github-contribution](../github-contribution/SKILL.md)) at handoff so both the product and this verification skill keep improving.
