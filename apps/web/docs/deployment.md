# Deployment

The web app runs as one Vercel project. Each deployment serves the UI, saved sessions, and the MCP endpoint together. There are two environments:

- **Preview** (development): one deployment per PR branch, with a URL that stays the same across pushes.
- **Production**: currently a beta on the project's `vercel.app` domain. It has its own database on the development Cloud SQL instance but still uses the development service account and Clerk instance; [Before real users](#before-real-users) lists what to replace.

Both are behind Vercel Authentication, so viewers need a Vercel team login. The current values of every setting below are in the Vercel project's environment variables (**Settings → Environment Variables**) and the Google Cloud console. Keep them out of this repository, which is public.

## Services

| Service                | Used for                                            | Preview                               | Production today                                   | Production before real users                                                 |
| ---------------------- | --------------------------------------------------- | ------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------- |
| Vercel                 | Hosting the app                                     | One URL per PR branch                 | The project's `vercel.app` domain                  | A `wenglab.org` subdomain                                                    |
| Cloud SQL (PostgreSQL) | Saved sessions, account settings, and agent threads | The development instance and database | Its own database on the development instance       | Its own login, on an instance sized and backed up for production             |
| Google service account | Letting Vercel connect to Cloud SQL                 | The development service account       | Same as Preview                                    | Its own service account                                                      |
| Clerk                  | Accounts and sign-in                                | The development instance              | Same as Preview                                    | The lab's production instance, which works only on a `wenglab.org` subdomain |
| Redis                  | Live session sync and agent commands                | The server set as `REDIS_URL`         | Its own `REDIS_URL`, which may be Preview's server | Same as today                                                                |

## Vercel

The project's Root Directory is `apps/web`, with files outside it included so the build reaches the workspace packages; `vercel.json` builds through Turbo. Under **Settings → Security**, OIDC federation is on in **Team** issuer mode, which is what Google trusts for Cloud SQL. Keep the maximum function duration at 300 seconds or more for the command stream.

Browsers block an HTTPS page from reading `http://` files, so `vercel.json` also sends `Content-Security-Policy: upgrade-insecure-requests`, which has them request a track's `http://` URL over HTTPS instead. A file whose host doesn't serve HTTPS still can't be read on a deployment, though it can locally, where the app itself is served over HTTP.

Each environment has its own copy of the variables below. Vercel applies a change only to new deployments, so redeploy the environment after changing one. A push to a PR branch also creates a new preview.

## Cloud SQL

A deployment reaches Cloud SQL without a stored Google key. Vercel gives each deployment an OIDC token, Google's Workload Identity Federation exchanges it for a service account's credentials, and the Cloud SQL connector uses those to open an encrypted connection to the instance's public IP. The app then logs into PostgreSQL with an ordinary username and password. Google decides whether a deployment may connect; PostgreSQL decides what the login may do.

| Variable                                                                  | Value                                                                  |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `INSTANCE_CONNECTION_NAME`                                                | `PROJECT_ID:REGION:INSTANCE`                                           |
| `DB_NAME`                                                                 | The database name                                                      |
| `DB_USER`, `DB_PASSWORD`                                                  | The app's PostgreSQL login. Enter the password as is, not URL-encoded. |
| `GCP_PROJECT_NUMBER`                                                      | The Google Cloud project number                                        |
| `GCP_WORKLOAD_IDENTITY_POOL_ID`, `GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID` | The pool and provider IDs                                              |
| `GCP_SERVICE_ACCOUNT_EMAIL`                                               | The service account's email                                            |

When one is missing, session requests fail with an error naming it rather than falling back to another database.

### Set up Google access

This is already done for the development resources. Follow it for a new environment or project, replacing `PROJECT_ID`, `PROJECT_NUMBER`, `SERVICE_ACCOUNT`, and `TEAM_SLUG` (the team slug from the Vercel dashboard URL, not its display name).

Enable the Cloud SQL Admin, IAM Credentials, and Security Token Service APIs, then create the service account and allow it to connect to Cloud SQL:

```sh
gcloud services enable sqladmin.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  --project=PROJECT_ID

gcloud iam service-accounts create SERVICE_ACCOUNT \
  --display-name="Genomebrowser on Vercel" --project=PROJECT_ID

gcloud projects add-iam-policy-binding PROJECT_ID \
  --member="serviceAccount:SERVICE_ACCOUNT@PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/cloudsql.client" --condition=None
```

Create a workload identity pool with an OIDC provider that trusts Vercel's issuer for the team. The provider must allow the audience `https://vercel.com/TEAM_SLUG`, which is the audience of the token Vercel gives every deployment. The app sends that token unchanged, so a provider left on Google's default audience rejects it:

```sh
gcloud iam workload-identity-pools create vercel \
  --location=global --display-name="Vercel" --project=PROJECT_ID

gcloud iam workload-identity-pools providers create-oidc vercel \
  --location=global --workload-identity-pool=vercel --project=PROJECT_ID \
  --issuer-uri="https://oidc.vercel.com/TEAM_SLUG" \
  --allowed-audiences="https://vercel.com/TEAM_SLUG" \
  --attribute-mapping="google.subject=assertion.sub"
```

Then allow deployments to act as the service account. A token's subject names the team, project, and environment, so each Vercel environment that connects needs its own binding. Run this once for `preview` and once for `production`:

```sh
gcloud iam service-accounts add-iam-policy-binding \
  SERVICE_ACCOUNT@PROJECT_ID.iam.gserviceaccount.com \
  --project=PROJECT_ID --role="roles/iam.workloadIdentityUser" \
  --member="principal://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/vercel/subject/owner:TEAM_SLUG:project:genomebrowser:environment:preview"
```

### Create a database

The instance needs a public IP but no authorized networks, since the connector authorizes connections through Google. Create the database and a login for the app in the Cloud SQL console, then [apply the migrations](#apply-migrations).

Migrations need a login that may change the schema and use the `drizzle` schema, where Drizzle records applied migrations. Run every migration as this one login, including any applied in Cloud SQL Studio, so that it owns every table. A later migration can change only a table its login owns, and the grants below cover only what the migration login owns.

If the app connects with a different login, that login needs access to every table and sequence the migrations create, now and in later migrations. First check that the migration login owns every table:

```sql
SELECT tablename, tableowner FROM pg_tables WHERE schemaname = 'public';
```

If another login owns a table, sign in as that login and give the table to the migration login. This moves the table's sequences with it. The owner must be a member of the migration login's role, or this fails with `must be able to SET ROLE`:

```sql
ALTER TABLE <table> OWNER TO <migration login>;
```

Then run this once in each database as the migration login, with the app's login in place of `app_user`:

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE ON SEQUENCES TO app_user;
```

The first two cover what exists. If another login owns any table, they fail with `permission denied` and grant nothing. The last two cover only what the migration login creates later, so a migration that adds a table needs no grant of its own as long as the migration login runs it. Without the sequence grants, the app can read a table whose rows a sequence numbers, such as a collection's tracks, but can't add to it.

## Clerk

Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` from the same instance.

- **Preview:** the development instance's `pk_test_` and `sk_test_` keys. It accepts any domain, keeps sign-in separate for each preview URL, and shows a development badge.
- **Production:** the lab's production instance's `pk_live_` keys. It accepts only `wenglab.org` and its subdomains, so on `vercel.app` every Clerk request fails with `host_invalid`. To use it, add a `wenglab.org` subdomain to the project for Production, create the DNS record Vercel shows, and open the app there.

Sessions belong to Clerk user IDs, so users of one instance never see sessions saved under the other.

## Redis

Set `REDIS_URL` to a Redis server that supports publish/subscribe and Lua scripts over TCP, such as a Redis database from the Vercel Marketplace. HTTP-only Redis APIs do not work. Use `rediss://` when the provider requires TLS.

Redis broadcasts session revisions and deletions across deployments of the same project, target environment and database. This keeps tabs connected to an older deployment up to date during a rollout. The channel prefix includes a hash of the [Vercel project ID and target environment](https://vercel.com/docs/environment-variables/system-environment-variables) (`VERCEL_PROJECT_ID` and `VERCEL_TARGET_ENV`, falling back to `VERCEL_ENV` for the target) and the database configuration.

For Cloud SQL, the database is identified by `INSTANCE_CONNECTION_NAME` and `DB_NAME`. For direct PostgreSQL connections, changing any part of `DATABASE_URL` changes the prefix. Local development and tests keep their own Redis namespaces.

Preview branches that share a database intentionally receive each other's events. An incorrect deletion or revision from one preview can affect tabs on another. Give a branch its own database to isolate its session events. Keep existing event types and required fields compatible during rollouts. Readers ignore extra fields on known events.

Browser-only agent commands, replies, connection leases, and scoped credentials stay separate per deployment. Preview and Production can share a Redis server without one deployment's agents reaching another's clients. Without `REDIS_URL`, sessions still save and agent state tools still run, but tabs sync only within one instance and browser-only tools fail.

## Collections trash

Deleted collections and tracks wait 30 days in Recently deleted. Every day at 09:00 UTC, the `purge-collections` schedule in `vercel.json` calls `GET /api/cron/purge-collections` to permanently delete items at least 30 days old. Keep `requestMethod` set to `GET` because [Vercel Schedules](https://vercel.com/docs/schedules) defaults to `POST`.

Set `CRON_SECRET` in Production to a random string of at least 16 characters. Vercel sends it as a bearer token with each request. Without it, the route refuses the request and deleted items keep counting toward their owners' limits.

Each Preview branch gets its own disabled schedule. Set `CRON_SECRET` for Preview before enabling the schedule or running it manually. To check a deployment, open **Schedules** in the Vercel project, select `purge-collections` for the intended environment, choose **Run Schedule**, and confirm success in the execution history.

## Gene, SNP, and cCRE search

Set `SCREEN_API_KEY` to a key for the lab's GraphQL gateway, from [console.wenglab.org](https://console.wenglab.org/). The toolbar's region search and the Regions panel's gene search post to `/api/screen-graphql`, which relays signed-in users' gene, SNP, and cCRE lookups, and nothing else, to `https://screen.api.wenglab.org/graphql` with the key, so the key never reaches the page or serves other queries. Without it, the route answers `Search is not configured`: the toolbar suggests coordinates only, the Regions panel's box says gene search is not available, and the rest of the app still works.

## Apply migrations

Builds do not run migrations. Preview and Production have separate databases, so apply reviewed migrations to both before deploying code that needs them. A migration takes effect at once for every deployment using that database, so prefer changes the deployed code tolerates, such as adding columns.

A database that misses a migration breaks whatever needs it, such as creating sessions. To see which migrations a database has, run this through the proxy or in Cloud SQL Studio:

```sql
SELECT id, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at;
```

Each row's `created_at` is a migration's `when` in `apps/web/drizzle/meta/_journal.json`. A journal entry with no row is missing. `db:migrate` applies, in order, every missing migration newer than the newest row. It skips a missing migration older than the newest row and still reports success, so apply that one by hand, as in [Apply migrations in the Cloud SQL console](#apply-migrations-in-the-cloud-sql-console). A gap like this comes from applying migrations out of order, such as one by hand before an earlier one, or one branch's migration on Preview before an older one from another branch.

### Install the tools

Migrations connect through the Cloud SQL Auth Proxy, which uses your Google account. Install the [Google Cloud CLI](https://docs.cloud.google.com/sdk/docs/install), then sign in, select the project, and install the proxy:

```sh
gcloud auth login
gcloud auth application-default login
gcloud config set project PROJECT_ID
gcloud auth application-default set-quota-project PROJECT_ID
gcloud components install cloud-sql-proxy
```

The application default credentials are what the proxy uses. Setting their quota project to the same project avoids API errors caused by a mismatched quota project. Your Google account needs the Cloud SQL Client role on the project.

### Run the migrations

Start the proxy and leave it running:

```sh
cloud-sql-proxy --address=127.0.0.1 --port=55433 INSTANCE_CONNECTION_NAME
```

One running proxy serves both databases on the instance. In another terminal, from the repository root, run the migrations with a login allowed to change the schema. First answer the prompts, which keep the password out of your shell history and work in zsh, the macOS default, and bash. Run this line on its own: pasted with the lines after it, `read` takes the next line as its answer. URL-encode special characters in the password, such as `@` as `%40`, because it becomes part of a URL:

```sh
printf 'Database: '; read -r DBNAME; printf 'DB user: '; read -r DBUSER; printf 'DB password: '; read -rs DBPW; echo
```

Then migrate, and forget the answers. Setting `DATABASE_URL` on the command overrides `.env.local`, so the migration cannot reach your local database by mistake:

```sh
DATABASE_URL="postgres://${DBUSER}:${DBPW}@127.0.0.1:55433/${DBNAME}" pnpm web db:migrate
unset DBNAME DBUSER DBPW
```

Run this once with Preview's `DB_NAME` and once with Production's.

`drizzle-kit migrate` reports only an exit code when it fails. To see the PostgreSQL error, test the same connection with `psql "postgres://…@127.0.0.1:55433/${DBNAME}" -c 'select 1'`, or check `pg_isready -h 127.0.0.1 -p 55433`, which tests the proxy without a login.

### Apply migrations in the Cloud SQL console

Cloud SQL Studio in the Google Cloud console can run a migration without local tools. Run it in each database. Run the migration's SQL file from `drizzle/`, then record it the way `db:migrate` does, or a later `db:migrate` runs it again and fails. Drizzle stores the SHA-256 hash of the file and the migration's `when` value from `drizzle/meta/_journal.json`:

```sh
sha256sum apps/web/drizzle/0002_example.sql
```

```sql
INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
VALUES ('<sha256 of the file>', <when from the journal>);
```

Run the migration and the insert in one transaction, signed in as the migration login. Apply missing migrations in journal order: once a newer one is recorded, `db:migrate` skips any older one still missing.

## Before real users

Set these on Production only and leave Preview on the development resources.

1. **Database.** Production already has its own database. Give it a login with only the privileges the app needs ([Create a database](#create-a-database) lists the grants), and move it to a production instance unless this one is sized and backed up for production. Check the instance's connection limit against expected traffic: each server process holds up to five connections.
2. **Google access.** Create a production service account with `roles/cloudsql.client`, grant `roles/iam.workloadIdentityUser` on it to `owner:TEAM_SLUG:project:genomebrowser:environment:production`, and remove that subject from the development service account.
3. **Clerk.** Serve Production on a `wenglab.org` subdomain, configure sign-in methods on the production instance, and switch Production to its keys. Eve sends Clerk cookies to `https://$VERCEL_PROJECT_PRODUCTION_URL` by default. If Vercel selects a different domain (including a `vercel.app` host), set `GB_AGENT_APP_ORIGIN` in Production to the full Clerk-enabled origin including `https://`. After deploying, start, reopen, and end a conversation on that domain. Sessions belong to Clerk user IDs, so users on the production instance won't own beta sessions saved under the development instance.
4. **Access.** Decide whether Production stays behind Vercel Authentication or opens to the public.

## Check a deployment

Open the deployment, sign in, create a session, change the region, then reload and reopen it. Then open Collections, open a Library collection, and copy a track to a new collection, which writes to the collections tables. Deployments are behind Vercel Authentication, so viewers need a Vercel team login. If the app shows that saved sessions are unavailable, open the deployment's runtime logs in the Vercel dashboard and find the `Session request failed` errors for `/api/sessions`.

To check remote control, open a session with remote control on, open AI Assist from the title row, and confirm it shows Connected. If it keeps reconnecting, find `Remote control request failed` or `Command relay Redis error` in the runtime logs for `/api/sessions/<id>/commands`.

| Error                                                                   | Cause and fix                                                                                               |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Clerk `host_invalid` in the browser                                     | Production instance keys on a domain outside `wenglab.org`. Use development keys or a `wenglab.org` domain. |
| `… is required for Cloud SQL`                                           | A Cloud SQL variable is missing for that environment. Set it and redeploy.                                  |
| `The audience in ID Token … does not match the expected audience`       | The Google provider does not allow `https://vercel.com/TEAM_SLUG`. Add it as an allowed audience.           |
| `Permission 'iam.serviceAccounts.getAccessToken' denied`                | No `roles/iam.workloadIdentityUser` binding for this environment's subject. Add the binding.                |
| `password authentication failed`                                        | `DB_USER` or `DB_PASSWORD` is wrong.                                                                        |
| `column … does not exist` or `relation … does not exist`                | The database schema is behind the code. Apply the migrations.                                               |
| `permission denied for table …`                                         | The app's login lacks grants. Check the table's owner, then see [Create a database](#create-a-database).    |
| `REDIS_URL must be set for agent commands`                              | `REDIS_URL` is missing for that environment. Set it and redeploy.                                           |
| Gene search says it is not available; `/api/screen-graphql` answers 503 | `SCREEN_API_KEY` is missing for that environment. Set it and redeploy.                                      |
| `/api/screen-graphql` answers 502                                       | The lab's gateway could not be reached or did not answer OK. Check its status; the key may also be invalid. |

[Back to the app README](../README.md)
