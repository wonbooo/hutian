CREATE TABLE "market_app" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"kind" text NOT NULL,
	"category" text NOT NULL,
	"icon" text NOT NULL,
	"version" text NOT NULL,
	"is_public" boolean DEFAULT false NOT NULL,
	"listed" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "desktop" (
	"user_id" text PRIMARY KEY NOT NULL,
	"wallpaper" text DEFAULT 'moon' NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_document" (
	"user_id" text NOT NULL,
	"app_id" text NOT NULL,
	"data" jsonb NOT NULL,
	"revision" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_document_user_id_app_id_pk" PRIMARY KEY("user_id","app_id")
);
--> statement-breakpoint
CREATE TABLE "installation" (
	"user_id" text NOT NULL,
	"app_id" text NOT NULL,
	"version" text NOT NULL,
	"position" integer NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "installation_user_id_app_id_pk" PRIMARY KEY("user_id","app_id")
);
--> statement-breakpoint
CREATE TABLE "app_release" (
	"app_id" text NOT NULL,
	"version" text NOT NULL,
	"url" text,
	"format" text,
	"payload" text NOT NULL,
	"digest" text NOT NULL,
	"bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_release_app_id_version_pk" PRIMARY KEY("app_id","version")
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "is_anonymous" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "market_app" ADD CONSTRAINT "market_app_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "desktop" ADD CONSTRAINT "desktop_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_document" ADD CONSTRAINT "app_document_user_id_app_id_installation_user_id_app_id_fk" FOREIGN KEY ("user_id","app_id") REFERENCES "public"."installation"("user_id","app_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "installation" ADD CONSTRAINT "installation_user_id_desktop_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."desktop"("user_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "installation" ADD CONSTRAINT "installation_app_id_version_app_release_app_id_version_fk" FOREIGN KEY ("app_id","version") REFERENCES "public"."app_release"("app_id","version") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_release" ADD CONSTRAINT "app_release_app_id_market_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."market_app"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "market_owner_name" ON "market_app" USING btree ("owner_id","name");--> statement-breakpoint
CREATE INDEX "market_public_listed" ON "market_app" USING btree ("is_public","listed");--> statement-breakpoint
CREATE INDEX "installation_release" ON "installation" USING btree ("app_id","version");