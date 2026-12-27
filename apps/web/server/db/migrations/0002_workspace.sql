CREATE TABLE "market_review" (
	"app_id" text NOT NULL,
	"user_id" text NOT NULL,
	"rating" integer NOT NULL,
	"comment" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_review_user_id_app_id_pk" PRIMARY KEY("user_id","app_id")
);
--> statement-breakpoint
ALTER TABLE "market_app" ADD COLUMN "review" text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "desktop" ADD COLUMN "preferences" jsonb;--> statement-breakpoint
ALTER TABLE "desktop" ADD COLUMN "synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app_release" ADD COLUMN "permissions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "app_release" ADD COLUMN "published" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "market_review" ADD CONSTRAINT "market_review_app_id_market_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."market_app"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_review" ADD CONSTRAINT "market_review_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_app" ON "market_review" USING btree ("app_id");--> statement-breakpoint
UPDATE app_release SET published = true FROM market_app WHERE market_app.is_public AND market_app.id = app_release.app_id AND market_app.version = app_release.version;
