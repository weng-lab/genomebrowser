CREATE TABLE "collection_tracks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"collection_id" uuid NOT NULL,
	"position" bigserial NOT NULL,
	"entry" jsonb NOT NULL,
	"origin" text
);
--> statement-breakpoint
CREATE TABLE "collections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner" text NOT NULL,
	"assembly" text NOT NULL,
	"name" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "collection_tracks" ADD CONSTRAINT "collection_tracks_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "collection_tracks_collection_idx" ON "collection_tracks" USING btree ("collection_id","position");--> statement-breakpoint
CREATE INDEX "collections_owner_idx" ON "collections" USING btree ("owner","assembly");--> statement-breakpoint
CREATE UNIQUE INDEX "collections_default_idx" ON "collections" USING btree ("owner","assembly") WHERE "collections"."is_default";