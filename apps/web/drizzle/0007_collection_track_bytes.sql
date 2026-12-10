ALTER TABLE "collection_tracks" ADD COLUMN "bytes" integer;--> statement-breakpoint
UPDATE "collection_tracks" SET "bytes" = octet_length("entry"::text);--> statement-breakpoint
ALTER TABLE "collection_tracks" ALTER COLUMN "bytes" SET NOT NULL;
