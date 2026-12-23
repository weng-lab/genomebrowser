-- Rebuilt as 0006 made it. An early version of 0009 had it ignore deleted collections, which 0010's
-- snapshot recorded and databases that ran that version still have. There an account can have
-- deleted default collections beside its current one, which this index refuses, so they become
-- ordinary deleted collections first. Other databases have none.
UPDATE "collections" SET "is_default" = false WHERE "is_default" AND "deleted_at" IS NOT NULL;--> statement-breakpoint
DROP INDEX "collections_default_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "collections_default_idx" ON "collections" USING btree ("owner","assembly") WHERE "collections"."is_default";--> statement-breakpoint
ALTER TABLE "collections" ADD COLUMN "starts_sessions" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "collections_starts_sessions_idx" ON "collections" USING btree ("owner","assembly") WHERE "collections"."starts_sessions";
