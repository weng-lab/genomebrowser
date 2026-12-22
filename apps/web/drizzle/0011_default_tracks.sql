-- Rebuilt as 0006 made it. An early version of 0009 had it ignore deleted collections, which 0010's
-- snapshot recorded and databases that ran that version still have.
DROP INDEX "collections_default_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "collections_default_idx" ON "collections" USING btree ("owner","assembly") WHERE "collections"."is_default";--> statement-breakpoint
ALTER TABLE "collections" ADD COLUMN "starts_sessions" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "collections_starts_sessions_idx" ON "collections" USING btree ("owner","assembly") WHERE "collections"."starts_sessions";--> statement-breakpoint
UPDATE "collections" SET "name" = 'My custom tracks' WHERE "is_default";
