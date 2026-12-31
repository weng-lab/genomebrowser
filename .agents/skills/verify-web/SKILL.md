---
name: verify-web
description: Drive, screenshot, record, and verify @weng-lab/web (the Next.js genome browser workspace and its Storybook design system) like a real user. Use whenever verifying UI or behavior changes in apps/web, capturing before/after screenshots or videos for PRs and bug reports, testing sessions/browser/regions/custom-tracks/remote-control/agent-chat flows live, or diagnosing visual/interactive regressions.
---

# Verify `@weng-lab/web`

Drive the real Next.js application (`@weng-lab/web`) through an isolated Playwright CLI session (`@playwright/test` 1.65+ / Chromium) with the [same isolated environment as the browser journeys](../../../apps/web/README.md#browser-journeys). Use the [feature map](features/README.md) to find the nearest executable example. Run it with `pnpm web test:e2e <filename>` before exploring a nearby case. Finish one run before starting the other in this checkout.

This skill complements static verification ([verify](../../../docs/contributing/verify.md)): use `pnpm format` and `pnpm verify` for code checks (`pnpm run doctor` is optional for manual React diagnostics), and `verify-web` to prove live UI and interactive behavior with screenshots, recordings, ARIA snapshots, and persistence checks.

## Prerequisites & installing Playwright

Before launching, make sure these are ready (from the repository root):

- Build the workspace packages with `pnpm exec turbo run build --filter='@weng-lab/web^...'` after installation or package edits. The default launch needs no `.env.local` or live provider keys.
- PostgreSQL (`127.0.0.1:5432`) is running (`pnpm web db:start` if Docker is available; otherwise verify it is already listening). Redis (`127.0.0.1:6379`) backs live sync and agent control. Override the defaults with `GB_TEST_DATABASE_URL` and `GB_TEST_REDIS_URL`.
- Workspace dependencies (`@playwright/test`) and Playwright's Chromium binary are installed, and `ffmpeg` is on `PATH` for video recording.

If Playwright Chromium (or `ffmpeg` when capturing video) is missing on the user's machine, **do not silently skip live verification**—prompt the user to install it with:

```sh
# Install workspace dependencies (includes Playwright) and download Chromium
pnpm install
pnpm exec playwright install chromium

# Required for video recording (.mp4 / .webm) and contact sheets
brew install ffmpeg              # macOS (or: sudo apt install ffmpeg on Debian/Ubuntu)
```

If the user prefers not to install it right now, stop live capture and state that exact blocker in the PR's `## Evidence` section.

## Launch

Launch a fresh account at `http://localhost:3099/browser` at `1440x900`. It uses a temporary migrated database, an isolated Redis namespace, locally signed Clerk cookies, a scripted Eve model and local file responses. The opening view has a synthetic Demo transcript and seven cCREs. Use `SOX2` for gene search and `https://data.example.test/signal.bw` or `https://data.example.test/peaks.bb` at `chr1:1-100` for custom tracks. Unmapped external requests are blocked.

```sh
.agents/skills/verify-web/scripts/verify-web.mjs launch
```

Ready signal: the command prints JSON containing `runId`, `baseUrl`, `browserSession`, `clerkUserId`, and `evidenceDir` and exits `0`. By then, `http://localhost:<port>/browser` has returned HTTP 200, the Clerk session is hydrated, and the `Account` button is present in the sidebar.

Other launch modes:

- **Live services.** Use `launch --live` when verifying Clerk sign-in or profile management, real Library data, other SCREEN lookups, or live model behavior. Configure `apps/web/.env.local` as in [the app README](../../../apps/web/README.md) for this mode. It uses the dedicated Clerk dev account `verify-web+clerk_test@example.com`.
- **Signed-out flows:** `.agents/skills/verify-web/scripts/verify-web.mjs launch --signed-out` (opens `/browser` without signing in and waits for `Sign in to open and save sessions.`).
- **Storybook (`apps/web/shared/ui` without DB or Clerk):** `.agents/skills/verify-web/scripts/verify-web.mjs launch --design` (starts Storybook at `http://localhost:6009` and waits for the explorer tree and preview iframe).
- **Custom port, viewport, or run ID:** `--port 3098 --viewport 1280x800 --run-id my-check` (override the Clerk test user with `GB_VERIFY_CLERK_USER_ID` or `GB_VERIFY_CLERK_EMAIL`).

Isolation rules:

- Always connect through `localhost`, never `127.0.0.1` — Clerk rejects `127.0.0.1` request URLs.
- `launch` refuses to start if the chosen port is already occupied. Do not double-drive a user's running `pnpm dev` server.
- Next.js holds `apps/web/.next/dev/lock` per checkout, so only one `next dev` process can run in the same checkout at a time. If this checkout is busy, follow [Verify alongside a running dev server](#verify-alongside-a-running-dev-server).
- `verify-web.mjs` always runs `playwright cli` with `--browser=chromium` and `cwd: /tmp/gb-verify-<runId>/` so `.playwright-cli/` stays out of the git worktree and is removed on `cleanup`.
- Only `--live` reuses the local `genomebrowser` Postgres database, isolated by user identity (`verify-web+clerk_test@example.com`). `launch` records any pre-existing sessions for that user so `cleanup` deletes only sessions created during the run.
- `launch --live` applies pending migrations to that database, and nothing undoes them. When the branch adds or changes a migration in `apps/web/drizzle/`, [make a copy of the database](../../../apps/web/README.md#try-a-migration-locally) and set `DATABASE_URL` to the copy on the `launch` command. Delete the copy after `cleanup`.

### Verify alongside a running dev server

Launch normally if your checkout is free, including when your tool already created a worktree. If `next dev` is running **in this checkout**, leave it alone. A different port alone cannot bypass the checkout lock.

Run this from the repository root with a free port. It snapshots staged, unstaged and non-ignored untracked files outside the repository. Use the temporary checkout's helper for every step so Playwright finds the same session.

```bash
(
  set -euo pipefail
  root=$PWD
  tree=$(mktemp -d "$HOME/gb-verify-XXXXXXXX")
  id=${tree##*/}
  git worktree add --detach "$tree" HEAD
  trap 'git -C "$root" worktree remove --force "$tree"' EXIT
  git diff --binary HEAD | git -C "$tree" apply --allow-empty
  git ls-files --others --exclude-standard -z |
    tar --no-recursion --null -T - -cf - | tar -xf - -C "$tree"

  cd "$tree"
  pnpm install --frozen-lockfile --offline
  pnpm exec turbo run build --filter='@weng-lab/web^...'
  verify=.agents/skills/verify-web/scripts/verify-web.mjs
  "$verify" launch --port 3098 --run-id "$id"
  trap '"$verify" cleanup --run-id "$id" && git -C "$root" worktree remove --force "$tree"' EXIT
  "$verify" doctor --run-id "$id"
  # Add browser and evidence commands here, each with --run-id "$id".
)
```

If dependencies are missing from the store, retry without `--offline`. Only for `--live`, follow the migration precautions above, run `install -m 600 "$root/apps/web/.env.local" apps/web/.env.local` just before launch and add `--live` to it. Never print or commit the file. The exit trap keeps evidence and leaves the checkout available for retry if cleanup fails.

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
5. The isolated Playwright CLI session is alive on `<baseUrl>` (`browser_session`).
6. `/api/sessions` returns HTTP 200 when `signed-in`, or HTTP 401 when `signed-out` (`auth`).
7. `ffmpeg` is on `PATH` (`ffmpeg`, advisory; required for video recording).

If `doctor` fails, do not keep driving. Inspect `/tmp/gb-verify-<runId>/server.log`, run `cleanup`, fix the cause, and re-launch.

## Drive

Run all browser interactions through the helper's `browser` subcommand so every call targets this run's isolated Playwright CLI session (`-s=gb-verify-<runId>`). It supports both native `playwright cli` commands (`snapshot`, `click <ref>`, `run-code`, `console`, `requests`, `generate-locator`, `recording-start`/`stop`) and `verify-web`'s ARIA locator and wait helpers:

```sh
.agents/skills/verify-web/scripts/verify-web.mjs browser snapshot
.agents/skills/verify-web/scripts/verify-web.mjs browser find role button click --name "Sessions" --exact
.agents/skills/verify-web/scripts/verify-web.mjs browser find role button click --name "Add custom tracks"
.agents/skills/verify-web/scripts/verify-web.mjs browser find label "Session name" fill "Demo session"
.agents/skills/verify-web/scripts/verify-web.mjs browser wait --text "All changes saved"
.agents/skills/verify-web/scripts/verify-web.mjs browser errors
.agents/skills/verify-web/scripts/verify-web.mjs browser console
```

Driving rules:

- Prefer ARIA roles and accessible names (`find role ... --name ...`), `find label` / `find placeholder`, or fresh element refs (`e12`) from `snapshot` over CSS selectors, DOM order, or pixel coordinates.
- Omit `--exact` on standard text buttons (MUI applies uppercase text-transform and prepends a leading space for leading icons, e.g., `"CREATE"`, `" Manage tracks"`, `" NEW SESSION"`). Use `--exact` for icon-button `aria-label`s like `"Sessions"` or `"Actions for session <name>"`.
- Wait on observable UI state rather than fixed sleeps: wait for `All changes saved` after mutations, wait for `!document.querySelector('[role="progressbar"], svg animateTransform[type="rotate"]')` before capturing track screenshots or triggering image exports, and wait for the URL to contain `/browser/` after creating or opening a session.
- [Wait for MUI menus and popovers](#wait-for-mui-menus-and-popovers) to finish opening before clicking inside them.
- Follow the linked journey and choose one extra case from the [feature map](features/README.md). Verify it through the same controls a user has.
- Inspect the matching [journey screenshots](../../../docs/contributing/verify.md#review-a-browser-journey) at full size. Reproduce suspected layout failures in the browser, then use [fix-bug](../fix-bug/SKILL.md) for a confirmed regression.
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

# YAML ARIA snapshot (.aria.txt)
.agents/skills/verify-web/scripts/verify-web.mjs snapshot sessions/created

# Deterministic dry run + user-paced 30 fps video recording (.mp4 + .contact-sheet.png)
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

Never record a PR demo by sending one interactive `browser` command per agent turn—each turn inserts multi-second LLM pauses that make the video slow and awkward to watch. Instead, run a **dry run first**, then replay the exact flow in one `playwright cli run-code` call:

1. **Explore & verify interactively first.** Drive the feature using `verify-web.mjs browser ...` to confirm exact accessible names, transitions, persistence after reload, and zero `browser errors`.
2. **Reset to the clean starting state** (signed in, target session/panel ready—do not record sign-in or setup) and write a JSON array of replay step arrays (for example `/tmp/gb-verify-<runId>/demo.json`):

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

   Wait on real UI state (`wait --text`, `wait --fn`, `wait --url`), including the [menu opening wait](#wait-for-mui-menus-and-popovers).

   **Visible typing vs instant fill.** In `--record` mode, `find ... fill` and `fill` automatically type character-by-character (`pressSequentially`) for short, single-line, non-URL, non-coordinate inputs (≤ 22 characters, clearing any existing value without extra cursor dead air), and instantly `fill` long text, multiline tables, URLs, and genomic coordinates. You can also use `find ... type` or `["keyboard", "type", "Enhancer scan"]` explicitly.

3. **Dry-run the script without recording:**
   ```sh
   .agents/skills/verify-web/scripts/verify-web.mjs replay /tmp/gb-verify-<runId>/demo.json
   ```
   Dry runs execute instantly via Playwright with zero glides or artificial sleeps. Confirm it exits `0` cleanly, then reset the starting state if the dry run mutated it.
4. **Record the deterministic take:**
   ```sh
   .agents/skills/verify-web/scripts/verify-web.mjs replay /tmp/gb-verify-<runId>/demo.json --record add-tracks/table-flow
   ```
   `replay --record` runs the entire script in one Playwright `run-code` call (zero agent pauses), captures a 30 fps CFR H.264 `.mp4` via `page.screencast` (`onFrame` piped to `ffmpeg`), renders Playwright's curved pointer (`showActions`), adds clean opening/payoff/closing holds (`--pace 450` ms, `--end-pause 900` ms, override with `--pace 0`), and writes a 4×4 scene-change `<name>.contact-sheet.png`.
5. **Inspect `<name>.contact-sheet.png`** for a clean start, each transition, and the expected final state without blank frames or clipped dialogs. The sheet samples distinct frames and can skip a brief notice entirely. If a notice is the only visible result, wait for its text in the replay (e.g. `["wait", "--text", "Deleted Copy of Enhancer scan"]`) and check the video itself before [attaching it](../github-contribution/SKILL.md#attaching-media).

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
- **Report skipped or blocked paths honestly:** if a precondition (such as missing Playwright Chromium, `ffmpeg`, Redis for Remote Control, or external track host reachability) is unmet, report the attempted command and exact unmet precondition rather than weakening the check.

## Cleanup

Always run cleanup at the end of a run — including after failed iterations — so no server process, port, browser daemon, or stray verification session is left behind:

```sh
.agents/skills/verify-web/scripts/verify-web.mjs cleanup
```

What `cleanup` does:

1. Drops the temporary database as the server stops. In `--live` mode it instead calls `DELETE /api/sessions/<id>` for every session created during this run (pass `--all-verify-sessions` to clear orphaned sessions from earlier crashed runs of the verify test user). Never touches any other user's sessions.
2. Closes only this run's Playwright CLI session (`-s=gb-verify-<runId>`).
3. Sends `SIGTERM` (then `SIGKILL` after 5s) only to the process group started by `launch`. Never kills by process name.
4. Deletes `/tmp/gb-verify-<runId>/` runtime scratch state (including `.playwright-cli/`).
5. **Preserves `/tmp/gb-verify-evidence/<runId>/`** and prints the surviving artifact paths and byte sizes. Confirm your proof files appear in that output.

## Helpers

All commands live in [scripts/verify-web.mjs](scripts/verify-web.mjs) (executable Node.js ESM backed by workspace `@playwright/test`):

| Command                                                                                                                                       | Purpose                                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `launch [--port <n>] [--run-id <id>] [--signed-out] [--design OR --live [--skip-migrate]] [--viewport <WxH>]`                                 | Start the local test environment, use `--live` for real providers or `--design` for Storybook, and open an isolated Chromium session.                                            |
| `doctor [--run-id <id>]`                                                                                                                      | Read-only check of PID, HTTP readiness, Postgres/Redis, `git HEAD`, browser session, and auth state.                                                                             |
| `browser [--run-id <id>] [--] <args...>`                                                                                                      | Run a Playwright CLI command (or `verify-web` `find`/`wait`/`errors` helper) against this run's isolated session.                                                                |
| `screenshot [--run-id <id>] <name> [--full]`                                                                                                  | Save a PNG screenshot to `/tmp/gb-verify-evidence/<runId>/<name>.png`.                                                                                                           |
| `snapshot [--run-id <id>] <name>`                                                                                                             | Save a YAML ARIA snapshot to `/tmp/gb-verify-evidence/<runId>/<name>.aria.txt`.                                                                                                  |
| `record [--run-id <id>] start\|restart <name> [--fps <n>] [--cursor \| --no-cursor] [--contact-sheet] [--format mp4\|webm] \| stop`           | Start, restart, or stop a video recording (`.mp4` with animated cursor by default) in `/tmp/gb-verify-evidence/<runId>/`.                                                        |
| `replay [--run-id <id>] <script.json \| -> [--record <name>] [--pace <ms>] [--end-pause <ms>] [--fps <n>] [--no-cursor] [--no-contact-sheet]` | Deterministically run a JSON list of commands in one Playwright `run-code` call: fast dry run by default, or 30 fps screencast `.mp4` + contact-sheet recording with `--record`. |
| `mcp-token [--run-id <id>]`                                                                                                                   | Print a short-lived Clerk Bearer token from the active browser session for `/api/mcp`.                                                                                           |
| `evidence [--run-id <id>]`                                                                                                                    | List all proof artifacts captured in the current run's evidence directory.                                                                                                       |
| `cleanup [--run-id <id>] [--all-verify-sessions]`                                                                                             | Delete verification sessions created during the run, close the browser, stop the server, delete scratch state, and keep evidence.                                                |

## Feature map & upkeep

Use [features/README.md](features/README.md) for journey links, product notes and exploratory checks.

Keep the map focused on what users see and do.

- **Update automatically with product changes:** whenever a user-facing feature in `@weng-lab/web` is added, changed, or removed, update the matching file in `features/` (and `features/README.md`) in the same change. Describe what users see and do, not implementation details.
- **Suggest GitHub issues for feedback:** whenever you hit a failure, hurdle, flaky wait, awkward flow, or missing harness capability while driving the app, check open issues first and suggest filing a GitHub issue (with the `agent-dx` label for harness/agent friction, following [github-contribution](../github-contribution/SKILL.md)) at handoff so both the product and this verification skill keep improving.
