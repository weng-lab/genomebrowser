# Web verification map

Pick the outcome closest to the change. Run the linked journey from the repository root with, for example, `pnpm web test:e2e sessions`. The spec owns the repeatable steps. Use the product notes to choose a nearby case the assertions miss.

| Product area | Repeatable example | Where to look beyond the example |
| --- | --- | --- |
| [Sessions](sessions.md) | [Live edits, copies, deletion and sign-out](../../../../apps/web/e2e/sessions.spec.mts) | Separate tabs, slow saves, session errors on any page, switching with work in progress |
| [Browser and export](browser-navigation.md) | [Navigate](../../../../apps/web/e2e/browser-navigation.spec.mts), [export real data](../../../../apps/web/e2e/add-tracks.spec.mts) | Hit targets, clipped glyphs and tooltips, download action and image |
| [Workspace panels](browser-navigation.md#panels) | [Drag, resize and reopen](../../../../apps/web/e2e/workspace-layout.spec.mts) | Reduced motion, narrow windows, keyboard focus |
| [Manage tracks](manage-tracks.md) | [Set and child visibility](../../../../apps/web/e2e/browser-navigation.spec.mts) | Optional set names, keyboard order, drag previews, pinned sets, sorting and Undo |
| [Saved regions](saved-regions.md) | [Reopen a group and recover from invalid input](../../../../apps/web/e2e/saved-regions.spec.mts) | Optional group names, overlapping highlights, group focus, keyboard dismissal |
| [Add custom tracks](add-tracks.md) | [Paste files and import a workbook](../../../../apps/web/e2e/add-tracks.spec.mts) | Assembly defaults, mixed imports and Undo, interrupted edits and large tables |
| [Collections](collections.md) | [Copy, delete and restore](../../../../apps/web/e2e/collections.spec.mts), [switch versions](../../../../apps/web/e2e/add-tracks.spec.mts) | Switch assemblies, delete and undo in mm10, expand notifications, browse GENCODE releases, filter and edit in bulk |
| [Remote control](remote-control.md) and [AI Assist](agent-chat.md) | [Stop, revoke access and export](../../../../apps/web/e2e/remote-control-and-agent.spec.mts) | An open dialog, a second tab, approvals and canceled work |

## Explore and show the result

1. Finish the Playwright run before [launching verify-web](../SKILL.md#launch). Both start Next.js in this checkout. Run `doctor` and confirm the intended mode and account. Work only in your own verification session.
2. The local launch has a fresh account, sample tracks, SOX2 lookup and scripted chat. Choose `--signed-out` for guest behavior or `--live` for hosted sign-in, other genomic files, data services or real model answers. Never use a live account for destructive checks without permission.
3. Use [accessible controls](../SKILL.md#drive) to reproduce the flow. Change one condition and inspect the actual screen. Check loading, empty and error states, focus, overlap and whether controls remain reachable. A passing assertion or an accessibility snapshot alone cannot show a clipping bug.
4. Capture the action and the result using [screenshots or a recording](../SKILL.md#evidence). Reopen saved changes. Check `browser errors`, report any unverified path and its exact blocker, then [clean up](../SKILL.md#cleanup) even on failure.

Update the index and relevant notes with every user-facing change. Describe entry points, outcomes, useful data and places to look for trouble. Keep executable steps in the specs. Check open issues before suggesting a new report about a broken flow or missing handle.
