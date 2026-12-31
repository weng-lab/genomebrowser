# Web app

`@weng-lab/web` is the Next.js genome browser application: saved sessions in PostgreSQL, accounts in Clerk, and an MCP endpoint through which AI agents control the open session.

```mermaid
flowchart TD
  User([User])
  Agent([AI agent])
  Client(Web client)
  subgraph Next[Next.js server]
    MCP[MCP endpoint]
    Sessions[Session routes]
    Service[Session service]
    Events[Events route]
    Commands[Commands route]
  end
  Redis[(Redis)]
  DB[(PostgreSQL)]
  Files[(Remote genomic files)]
  Clerk[Clerk]
  User -->|uses| Client
  Agent -->|calls tool| MCP
  MCP -->|runs state tool| Service
  Client -->|sends edits| Sessions
  Sessions -->|merges edits| Service
  Service -->|stores snapshot| DB
  Service -->|publishes revision| Redis
  Redis -->|delivers revision| Events
  Events -->|streams revision| Client
  MCP -->|relays browser-only tool| Redis
  Redis -->|delivers command| Commands
  Commands -->|pushes command| Client
  Client -->|reads track files| Files
  Client -->|signs in| Clerk

  classDef actor stroke-width:2px,stroke-dasharray:5 3
  classDef frontend stroke-width:3px
  class User,Agent actor
  class Client frontend
  linkStyle 3,4,5,6,7,8 stroke-width:3px
```

PostgreSQL holds the authoritative session. Tabs send their edits as section patches, the session service merges them, and Redis carries a revision hint to every open tab of the session, which then fetches the latest state. Agent state tools (`set_region`, `list_tracks`, `sort_tracks`, `set_track_metadata`) take the same path, so they work with any number of tabs open, including none. Browser-only tools (`export_image`, `add_tracks_from_urls`, `take_control`, `release_control`) still reach one tab through Redis and the command stream, and the tab's reply takes the same route back. Requests and streams can be on different server instances, which is why Redis sits between them. [ADR 0008](../../docs/adr/0008-server-authoritative-live-sessions.md) records the design.

## DGV Structural Variation

In an hg38 session, open **Tracks** › **Library** › **Population Variation** › **DGV Structural Variation** and choose **Add all 3 tracks**. The set contains the merged regions, supporting variants, and Gold Standard variants. Each track has its own display, variant filter, and color settings. Select a variant to inspect the available study and sample information.

## gnomAD

In an hg38 session, open **Add tracks** › **Library** › **Population Variation**, then choose **Add all 5 tracks** on the **gnomAD** card. The set contains Exomes, Genomes, Rare CNV Variants, Transcript LoF, and Transcript Missense. Use each track's settings for its display, labels, and filters, and select an annotation for details. The Add custom tracks dialog directs these predefined sources to the Library.

## GWAS Catalog track

GWAS Catalog is supplied through the Library with a predefined hg38 data source. In an hg38 session, open **Tracks** › **Library** › **Clinical and Disease Associations** › **GWAS Catalog** and add the track. Hover an association for its trait and p-value, or select it for study details. The track uses a [BigBed converted from the UCSC hg38 table](../../tools/gwas-catalog-to-bigbed/README.md).

## GENCODE releases

Open **Tracks** › **Library** › **Gene Annotations** › **GENCODE**. For hg38, expand v50, v49, v48, v47, v46, v40, or v29. For mm10, expand vM25. Choose **Basic** or **Comprehensive**. The Collections page groups the same BigGenePred tracks by release.

## UCSC repeat annotations

In an hg38 or mm10 session, open **Add tracks** › **Library** › **Repeats and Genome Quality** › **Repeat Annotations**. Choose **RepeatMasker** and use **Annotation view** in its settings to switch between **Standard annotations** and **Joined repeats**. The RepeatMasker BigBeds come from the UCSC tables for [hg38](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/) and [mm10](https://hgdownload.soe.ucsc.edu/goldenPath/mm10/database/). See [how to rebuild the mouse BigBeds](../../tools/ucsc-annotations-to-bigbed/README.md#mm10-repeatmasker).

For hg38, **Repeat Annotations** also contains Simple Repeats and Segmental Duplications. Add the gaps track from **Assembly Gaps**. Select an interval for its annotation details. These tracks use predefined [BigBeds converted from UCSC hg38 tables](../../tools/ucsc-annotations-to-bigbed/README.md).

## HGNC

In an hg38 session, open **Add tracks** › **Library** › **Gene Annotations** › **HGNC**. Select an annotation for its approved name, aliases, locus type, and external database links. The track settings control labels, locus-type filters, color, and density.

## NCBI RefSeq tracks

In an hg38 session, open **Tracks** and find **NCBI RefSeq** under **Library** › **Gene Annotations**.
Open it and click **Add all 2 tracks** to add RefSeq Curated and RefSeq All as a track set, or add either track on its own.
Adding both at once from the Collections page groups them the same way.
The set uses hosted BigGenePred files [generated from the UCSC hg38 tables](../../tools/refseq-to-biggenepred/README.md).

## Run locally

You need Node.js 24 or newer and Docker. From the repository root:

```sh
pnpm install --frozen-lockfile
cp apps/web/.env.example apps/web/.env.local
pnpm web db:start
pnpm web db:migrate
pnpm dev
```

Before `pnpm dev`, set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` in `apps/web/.env.local` to the Clerk development instance's `pk_test_` and `sk_test_` keys. Get them from the Clerk Dashboard or a project maintainer. Without them every request fails. `.env.example` describes the other variables.

Open `http://localhost:3000/browser`. The dev and start scripts bind to `localhost` on purpose: Clerk rejects the request URLs Next.js produces for `127.0.0.1`, so connect through `localhost` when tunneling.

`pnpm dev` also starts the Eve agent behind the AI Assist panel with `eve dev --resume`, so a session's agent conversation survives restarting the dev server. Set `GB_EVE_DEV_PORT` to pin its port.

`pnpm web db:start` runs PostgreSQL and Redis from `compose.yaml`, matching the defaults in `.env.example`. `pnpm web db:stop` stops them. Without `REDIS_URL`, an in-memory bus keeps tabs in sync within one server process, so sessions load, save, and sync without Redis; AI Assist and browser-only tools need it.

## Database changes

After changing a table in `features/*/server/table.ts`, run `pnpm web db:generate` and commit the new files in `drizzle/`. Builds never run migrations.

### Try a migration locally

Until a migration is settled, try it on a copy of your local database, so there is nothing to undo. Drizzle has no command to reverse a migration. If you edit one you already applied, `db:migrate` doesn't run it again, but still reports success.

With the services from [Run locally](#run-locally) running, copy the database, migrate the copy, and run the app on it. From the repository root:

```sh
docker compose -f apps/web/compose.yaml exec -T postgres sh -c \
  "createdb -U genomebrowser trial && pg_dump -U genomebrowser genomebrowser | psql -qo /dev/null -U genomebrowser trial"
DATABASE_URL=postgres://genomebrowser:genomebrowser@127.0.0.1:5432/trial pnpm web db:migrate
DATABASE_URL=postgres://genomebrowser:genomebrowser@127.0.0.1:5432/trial pnpm dev
```

Setting `DATABASE_URL` on a command overrides `.env.local`, so your own database stays as it was. When you're done, stop the app and delete the copy. If you edit the migration, delete the copy and make a new one:

```sh
docker compose -f apps/web/compose.yaml exec -T postgres dropdb -U genomebrowser trial
```

A copy includes every migration your local database already has. If the one you're trying is among them, undo it in the copy before you run `db:migrate`. Undo any newer ones too, because Drizzle only runs migrations newer than the last one applied. Open the copy with:

```sh
docker compose -f apps/web/compose.yaml exec postgres psql -U genomebrowser trial
```

For each migration, newest first, run SQL that reverses it, then delete its row from `drizzle.__drizzle_migrations`. The row's `created_at` is the migration's `when` in `drizzle/meta/_journal.json`.

Reversing a migration doesn't bring back data it deleted or changed, so leave your local database alone until the migration is settled. If the settled version differs from the one your local database has, undo the old one there the same way, then run `pnpm web db:migrate`.

## Track sets

A session snapshot saves track-set membership and visibility and independently hidden tracks, alongside its browser settings, tracks, metadata, pins, and saved regions. Track-set and child-visibility edits autosave with the session and survive reloading, switching sessions, and Save a copy. Older snapshots without the optional track-set fields restore with no track sets or independently hidden tracks; no database migration is needed.

The web app uses a compact 24-unit track-control column, including when opening older sessions that saved a wider margin. The margin follows the current app layout; saved track data, regions, and other browser settings are restored.

The browser supplies track-set controls, and the app shows a set's settings in a right panel tab instead of core's settings dialog. A set's bracket menu opens its tab, named for the set, with **Pin track set** and **Remove track set** beside its title. Its **Track set** section shows or hides the set, locks or allows moving tracks into or out of it, and sets one display mode for all children; its **Tracks** section sorts the children, changes their visibility, and expands each child's own settings inline, where **Apply to all** stays within the set. The tab closes when the set is removed. Dragging into the middle half of another standalone track outlines both rows; releasing creates a named track set, while moving toward an edge switches to reordering. Dragging within the same set only reorders its children, including at its inner edges; moving to a different set is a separate transfer. Tracks can move into or out of a set when its settings allow it, and removing a set keeps its tracks. Moving or deleting members that leave one track automatically ungroups that remaining track, preserving its settings, position, visibility and pinning; the result saves with the session.

In hg38, **Library → Evolutionary Conservation → Conservation** adds 100-way phyloP Scores, 100-way phastCons Scores, and phastCons Conserved Elements as one track set. **Library → Regulation and Epigenomics → Layered ENCODE4 H3K27ac** adds one track with independently selectable organ and biosample signals.

## Tests

`pnpm web test` runs the app's tests. Database tests are skipped unless `GB_TEST_DATABASE_URL` is set, and relay and MCP tests are skipped unless `GB_TEST_REDIS_URL` is set. CI always runs them. With the compose services:

```sh
GB_TEST_DATABASE_URL=postgres://genomebrowser:genomebrowser@127.0.0.1:5432/postgres \
GB_TEST_REDIS_URL=redis://127.0.0.1:6379 \
pnpm web test
```

### Browser journeys

Run the [Playwright journeys](e2e/) from the repository root. After installing dependencies, prepare the local services, Chromium and the workspace packages once.

```sh
pnpm web db:start
pnpm exec playwright install chromium
pnpm exec turbo run build --filter='@weng-lab/web^...'
pnpm web test:e2e
```

Pass a filename to focus a run, for example `pnpm web test:e2e saved-regions`. Rebuild the packages after editing their source. The suite starts its own Next.js development server on a free localhost port. Stop any other Next.js dev server in this checkout first. For a failed run, use the `playwright show-trace` command in its output.

Each run creates, migrates and drops a PostgreSQL database and uses its own Redis namespace. Each test starts in a fresh browser context as a different user. Set `GB_TEST_DATABASE_URL` (with permission to create databases) and `GB_TEST_REDIS_URL` to override the compose defaults. No Clerk tenant, external files or model key are needed. Clerk's server middleware verifies locally signed cookies. The hosted sign-in UI, remote file hosts, SCREEN, gene aliases and the model are simulated. The same environment powers [verify-web](../../.agents/skills/verify-web/SKILL.md). Use its `--live` option for real providers and data.

### Agent evals

`evals/` holds model evals of the agent's judgment. They stub every browser tool, but the agent still lists its tools from the app, so start `pnpm dev` with Redis running, then run `pnpm web eval` from the repository root. They call the real model, so they cost tokens and are not part of `pnpm verify`; use `--repeat` to see how stable a result is.

## Storybook

`pnpm web storybook` serves the design system tokens and shared components in `shared/ui/` at `http://localhost:6006`, without sign-in or a database. `pnpm web storybook:build` writes a static build to `apps/web/storybook-static/`.

## Connect an MCP client

The endpoint is `http://localhost:3000/api/mcp`. Send the session owner's Clerk session token as `Authorization: Bearer <token>`, and pass the session ID from the browser URL as `sessionId`. Remote control must be on in Settings; browser-only tools also need a tab with the session open.

### Navigate with `set_region`

Pass the hg38 session's `sessionId` and one `region` value. Copy coordinates from the browser directly into a string. Use an object for coordinates that are already zero-based and half-open.

| `region` input                                  | Convention                 | Saved and returned interval |
| ----------------------------------------------- | -------------------------- | --------------------------- |
| `"chr1:1,001-2,000"`                            | One-based, inclusive range | chr1 `[1000, 2000)`         |
| `"chr1:1"`                                      | One-based single position  | chr1 `[0, 1)`               |
| `{"chromosome":"chr1","start":1000,"end":2000}` | Zero-based, half-open      | chr1 `[1000, 2000)`         |

Commas are optional in display text. The tool rejects whitespace-separated BED text and mixed inputs. It returns the saved numeric `region` and a `clamped` flag indicating whether the range was clipped to the chromosome. A range entirely outside the chromosome fails without changing the session.

## Deploy

[Deployment](docs/deployment.md) lists the services each environment uses and how to connect them.
