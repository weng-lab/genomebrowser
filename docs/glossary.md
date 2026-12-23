# Glossary

Domain terms for code, issues, and docs. Add new domain concepts here when two names start to compete (domain concepts only, not UI part or code names).

## Browser and coordinates

- **Browser instance**: One mounted genome browser with its own rendering and track resources; the **host application** embeds it. Instances may share stores.
- **Browser store / track store**: Host-owned stores. Browser store holds assembly, viewport, highlights, and browser settings; track store holds track modules, instances, order, and configuration. A **session** is the web app's saved browsing setup, not either store.
- **Viewport / render region**: Viewport is the visible genomic span (**zoom** changes span; **scale** changes drawing/control size). **Render region** is the span prepared for drawing, including **overscan** for panning.
- **Coordinate space**: Genomic bases, logical SVG units, or screen pixels — always specify which. Internal genomic coordinates are **0-based, half-open** (`[start, end)`, [ADR 0006](adr/0006-internal-zero-based-coordinates.md)); **display coordinates** are **1-based, inclusive** (UCSC style), converted only at user-facing inputs/labels.
- **Region / locus**: A region is a span on one chromosome; a locus is a biological location (e.g., a gene).
- **Highlight / saved region / region group**: A highlight marks a region across all tracks. In `apps/web`, a saved region is a named highlight persisted in the session; a region group gathers saved regions under a name and color.

## Tracks, collections, and fetching

- **Track (track instance)**: One configured visualization in a browser. A **pinned** track is excluded from drag reordering and sorting (it is not sticky on scroll).
- **Track set**: A runtime parent grouping configured tracks while each child keeps its own data, rendering, and settings (distinct from a track collection catalog).
- **Track block**: A standalone track or a track set treated as a single unit for ordering and pinning.
- **Track module / module registry**: Reusable implementation of a track type (fetching, rendering, validation, optional settings/tooltips), mapped by type ID.
- **Track configuration / source ownership / track metadata**: Base settings plus module-specific config. Source ownership records whether host or user controls a track's data source. Track metadata (assay, cell type, user tags) is descriptive and never changes fetching or drawing.
- **Display mode / collection grouping**: Display mode is how a track module draws its data; a collection's grouping organizes a track catalog.
- **Base-pair detail**: Per-base glyphs drawn only when zoomed in far enough.
- **Row layout**: Packing items into rows inside one track (`row height` != `track height`; row layout != track order).
- **Track collection / collection entry / qualified track ID**: A catalog of configured tracks for one assembly. A **collection entry** is a recipe for one track (its type, configuration, and metadata); creating a track copies those starting values so editing the track never changes the entry. A qualified track ID (`collection::entry`) identifies an entry across collections. A collection's **grouping** names metadata fields, outermost first, that group its tracks when a track picker opens it; people can change it there.
- **Render demand / fetch-affecting configuration / track resources**: Render demand is the region + width requested from a track's fetcher. **Fetch-affecting configuration** is configuration whose change requires fetching again. Track resources (readers, caches) persist across fetches and release when the track or stores unmount.

## App (`apps/web`)

- **Workspace**: Generic frame (navigation, side panels, layout) free of session, browser, or page state.
- **Session / snapshot**: A named browsing setup for one assembly owned by one account. One **open session** per tab; its **snapshot** is serializable setup only (no fetched data, loading state, resources, or functions).
- **Collection / built-in collection / Library**: An account's collection holds tracks by value, as collection entries: the same file in two collections is two tracks, each with its own settings. Its tracks are in the order they were added until someone reorders them. Collections and sessions never change each other; a session takes copies of collection tracks. Adding tracks skips those whose file the session already shows, whatever their settings; tracks of one file added together all go in. Each assembly has two **built-in collections**, made when the account first lists its collections, which can be emptied but not renamed or deleted: **My custom tracks** gets the tracks a save puts in no named collection, and every new session starts with copies of the tracks in **Default tracks**, below the ruler, which is in no collection. Deleted collections and removed tracks wait in **Recently deleted** for 30 days, still counting toward the account's limits, until they're restored, deleted forever, or purged. The **Library** is the curated, read-only collections the app ships, listed under **Library groups** (such as a data source) that only organize the display. A copy of a Library track keeps no link to it: copies pair with the tracks they came from by the file they show.
- **Revision / conflict / save ID**: Each save advances a session's revision via server-merged section patches announced to open tabs. Conflicts happen only when merge retries exhaust (never silent overwrite). Save IDs deduplicate retried saves.
- **Command / reply**: An isomorphic MCP action definition. **State commands** run server-side against the saved session (even with 0 tabs open), some after first reading the account's data, such as collection tracks to add; **account commands** run server-side against the account's data outside the session, such as its collections and the Library, for the session's assembly (also with 0 tabs open), and tell the session's open tabs when they change it; **browser commands** need DOM or browser-side fetches and run in the tab. A successful state command reply means the change was saved (for writes); a successful browser command reply means the stores accepted it and, for commands that change the session, that the session saved the change so later state commands see it. A reply never means track data finished loading.
- **Remote control / command relay / lease**: **Remote control** is a tab's connection for receiving commands for its open session, governed by an account preference that is on by default (turning it off blocks all agent access while manual browsing keeps working). The Redis relay bridges browser commands between server instances and tabs; a session's **lease** names the one connection that receives its commands.
- **Agent removals / removal**: A **removal** is an agent command that takes away something of the user's (session tracks, collection tracks, collections); it declares `removes`, and MCP lists it with `destructiveHint`. The account's **Agent removals** setting decides whether one runs: **Ask me** (the default) lets AI Assist ask the user through Eve's approval and refuses other agents, which the app can't ask through; **Allow** runs it; **Never** refuses it. The server checks the setting on every removal, and under Ask me runs an AI Assist removal only when Eve's call says the account's user approved it. Listing and restoring Recently deleted aren't removals.
- **Agent thread / run / control lock**: One Eve conversation per session (shared across tabs until **New conversation** or session deletion). A **run** is the agent's work on one message and lives only while a tab holds the session. **Control lock** blocks user UI controls (not stores) during multi-step agent workflows, ends with its run, and an agent can give back only a lock it took.

## Testing

- **Render budget**: Exact committed React render count allowed for an interaction.
