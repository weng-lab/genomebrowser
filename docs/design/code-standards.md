# Code standards

Product and implementation constraints that lint and TypeScript cannot enforce. Take syntax and local patterns from the code; when nearby code disagrees with this page, follow this page in new code.

## React and browser instances

- **Reactive props:** A prop read only on mount must be named `initial*` or `default*`. Every other prop stays reactive; do not copy it into state and ignore later updates.
- **Independent instances:** Browser instances are independent unless the host passes the same stores. Scope providers, refs, and mutable resources to one instance — never add module-level registries, globals, or side channels (for example, image export takes `svgRef` on `GenomeBrowser`, not a registry keyed by browser store, rejected in #379).
- **Single operation owner:** Give one owner the full lifecycle of an operation (start, transient state, commit, interruption, cleanup) rather than splitting flags or cancellation across callers. Extend existing owners (`GenomeBrowser`, `BrowserProvider`, `BrowserCanvas`, stores, track modules) instead of adding pass-through wrappers or compatibility shims unless asked. Generalize after a second concrete use, apply the deletion test (if removing a layer only removes handoffs, delete it), and treat existing file/package boundaries as history rather than a reason to keep a bad split.
- **Render profiling:** When re-render behavior matters, measure it with the `verify-renders` skill instead of guessing.

## Embedded UI

- Packages render inside scientific host sites. Use MUI and inherit colors, spacing, and typography from the host theme; track colors come from track config, independent of chrome.
- Settings apply live; use Apply/Cancel only when a workflow genuinely needs a draft, and preserve entered values on validation failure. Track modules own their settings forms; core owns the track settings around them and the window they open in, and a host can show them in its own element instead, in its own pane, through `GenomeBrowser`'s `trackSettings`.
- Keep labels visible, name icon actions, never use color as the sole state signal, and wrap or stack on narrow viewports rather than shrinking controls.

## Agent invariants (`apps/web`)

- Every agent operation also exists in the UI and mutates the same authoritative session state — never a separate agent copy of the browser.
- Disabling agents in account settings blocks all agent access, not just the UI panel. Manual browsing keeps working when agents are off, unavailable, or rate-limited.
- Images an agent exports go to the user, never into model context.
- A session ID alone grants nothing: authorize every agent request against the signed-in owner.
- Each saved session has one agent thread; the app stores only its current Eve session ID (never transcripts), and every read, follow-up, and Stop must name that session's thread.
- A run lives only while a tab holds its session. Stop always works, even with agents off. A stopped or failed run keeps completed changes and applies no more, and the agent reports a change as done only after its tool succeeds.
- The control lock is for multi-step workflows and never outlives its run. It blocks the user's controls, not the stores, so agent commands keep working.

Tests follow [testing](../contributing/testing.md).
