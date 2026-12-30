# `@weng-lab/web` verification map

This directory is the maintained source for verifying the user-facing behavior of `@weng-lab/web`. Read this index before driving the app, then follow the matching feature file as the recipe.

## Baseline preconditions

- Launch `@weng-lab/web` on `localhost` with `.agents/skills/verify-web/scripts/verify-web.mjs launch`.
- The default [local fixtures](../SKILL.md#launch) cover the opening tracks, SOX2, sample BigWig and BigBed files and scripted chat, with a new account and database per run. Use `launch --live` for the hosted sign-in UI, real annotations, other data or live model responses. Only `--live` applies migrations to the configured database. Use a [copy of the local database](../../../../apps/web/README.md#try-a-migration-locally) in that mode when migrations change.
- Run `.agents/skills/verify-web/scripts/verify-web.mjs doctor` and require `healthy: true` with `mode: "signed-in"` (or `mode: "signed-out"` when explicitly testing signed-out flows).
- Never drive a server instance that was not started by this verification run.

## Driving conventions

- Start every recipe from the baseline state unless its `Preconditions:` say otherwise.
- Prefer ARIA roles and accessible names (`find role <role> <action> --name "<label>"`), `find label` / `find placeholder`, or fresh element refs (e.g. `e12`) from `snapshot` (or `snapshot -i`) over CSS selectors or DOM positions. Omit `--exact` on standard buttons whose visible label may be uppercased or include a leading icon space; keep `--exact` on explicit `aria-label` icon buttons.
- Wait on observable UI state (`All changes saved`, visible dialog title, URL transition, absent loading spinners via `!document.querySelector('[role="progressbar"], svg animateTransform[type="rotate"]')`) instead of fixed sleeps.
- After opening a MUI menu or popover, use the [opening wait](../SKILL.md#wait-for-mui-menus-and-popovers) before clicking inside it. Repeat for submenus.
- Run all browser commands through `.agents/skills/verify-web/scripts/verify-web.mjs browser ...`.
- Save all proof artifacts through `verify-web.mjs screenshot`, `snapshot`, `record`, or `replay --record` so they land in `/tmp/gb-verify-evidence/<runId>/` and survive `cleanup`.
- Clean up after every run (including failed runs) with `.agents/skills/verify-web/scripts/verify-web.mjs cleanup`.

## Keeping the map honest and reporting feedback

- This map reflects the **product** from the user's point of view, never internal code. Whenever a user-facing feature is added, changed, or removed in `@weng-lab/web`, update this index and the matching feature file in the same change.
- Whenever driving the app surfaces a hurdle, broken flow, missing accessible handle, or harness gap, check open issues first and suggest filing a GitHub issue (with reproduction steps, evidence, and the `agent-dx` label for harness/agent friction) at handoff so the feedback is tracked.

## Proof and skip reporting

- Capture both the user action (or before state) and the resulting state, not only the final screen.
- UI proof includes a PNG screenshot (plus ARIA snapshot where text/roles matter) or a deterministic `.mp4` recording via `replay --record` for multi-step flows showing the app workspace and resulting state.
- Mutation proof includes a read-only second view of the persisted value (reload the page, show the Sessions panel, or inspect the reopen result).
- Check `.agents/skills/verify-web/scripts/verify-web.mjs browser errors` before finishing and report any page errors.
- Report any unreachable path with the attempted command and exact unmet precondition (for example, Redis unavailable for Remote Control or an unreachable external genomic file host).
- Never report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order:

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with verify-web` starts with `Preconditions:` and uses labeled bullets pairing each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

- [Sessions](./sessions.md) covers the Sessions panel and creating, opening with compact track controls, switching (from the session menu on any page, and reopening the tab's session after a reload), inline renaming, copying, searching, deleting one or all saved sessions, creating track sets by dragging, reordering tracks from anywhere on their control bars, distinguishing drag previews from clicks, reordering and sorting within a set, restoring hidden tracks to view when ungrouping and saving sessions, opening a set's settings in a right panel tab, and closing that tab when the set is removed.
- [Browser navigation and image export](./browser-navigation.md) covers coordinate search, pan/zoom controls, ClinVar density and filters, feature details for every feature track in right panel tabs, tooltip dismissal during interactions, track settings in right panel tabs, previewing and applying track sorts with pinned tracks and sets, and SVG/PNG download.
- [Manage tracks](./manage-tracks.md) covers the `Manage tracks` tab: listing the session's tracks and track sets in browser order, sorting them, dragging tracks and sets into a new order or into and out of sets, making track sets, moving tracks into and out of sets, hiding, showing, pinning, and unpinning tracks and sets, opening their settings, and removing a track or a set from the session with Undo.
- [Saved regions and groups](./saved-regions.md) covers saving the current view or custom coordinates, jumping to regions, grouping, hiding, and deleting regions.
  - Gene search replaces old suggestions with `Looking up genes…`. If the new lookup fails, `Apply` explains how to use coordinates instead.
- [Add custom tracks](./add-tracks.md) covers pasting, reviewing in a table that checks each track at once, editing in cells, row panels, and the bulk bar, and adding hosted BigWig, BigBed, BigGenePred, BAM, dynseq, and methylC tracks (with named files) to the session or a collection, including tables of tracks from spreadsheets, and following the Library link offered for Problematic Regions and gnomAD URLs.
- [Tracks and collections](./collections.md) covers the Collections page (your collections, the built-in My custom tracks and Default tracks, the Library, GENCODE’s expandable release rows, and adding tracks to the open session, removing them, or switching between the session's version of a track and the collection's, from its In session column or the selection bar), saving tracks by URL, copying and moving tracks between collections, putting a collection's tracks in order, editing the user's tracks in the table and its row panels (settings, types, and metadata, one or many at once), Undo, deleting collections and restoring them from Recently deleted, and the browser's Add tracks panel (the Tracks panel), with `My collections` and `Library` tabs and one search across both, which adds collection tracks to the open session from Library groups such as Gene Annotations, Population Variation, and Clinical and Disease Associations, opens Add custom tracks, links every collection and Library group to the Collections page, and saves the session's tracks to a collection.
  - **SCREEN** checks adding Aggregate signals and browsing ENCODE tissue collections alongside cCREs, plus redirecting former ENCODE Library links.
  - **Problematic Regions** checks adding ENCODE Blacklist V2 and GRC Exclusions from Add tracks → Library → Repeats and Genome Quality, inspecting a GRC exclusion, and reloading independent display settings.
  - **Conservation and Layered ENCODE4 H3K27ac** checks adding the three-track Conservation set from Library → Evolutionary Conservation, checking the Dense default, inspecting a conserved element, and saving its display settings, and adding the standalone organ overlay from Library → Regulation and Epigenomics.
  - **gnomAD** checks adding its five tracks from Add tracks → Library → Population Variation and verifying feature details and density.
- [Settings and MCP remote control](./remote-control.md) covers toggling Remote Control, checking AI Assist connection status, navigating through `/api/mcp` with display text or numeric coordinates, finding, inspecting (with each track's files and settings, and copies of one file), and adding tracks from collections and the Library, saving and organizing tracks in the user's collections, and the Agent removals setting with the tools it governs (removing session and collection tracks, deleting collections, and restoring from Recently deleted).
- [Agent chat, preferences, and control](./agent-chat.md) covers the right panel's tab strip (opening AI Assist from the title row, the New tab launcher, preview tabs that the next tab replaces until double-clicked, closing and reopening tabs, and reordering them), messaging the agent in AI Assist, stopping a run, keeping or resetting a session's conversation, the agent's control banner, approving or denying the agent's removals, and saving agent preferences.
