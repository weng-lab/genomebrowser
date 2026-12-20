DROP INDEX "collections_default_idx";--> statement-breakpoint
ALTER TABLE "collection_tracks" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "collections" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "collections_default_idx" ON "collections" USING btree ("owner","assembly") WHERE "collections"."is_default" and "collections"."deleted_at" is null;