ALTER TABLE "app_record" DROP CONSTRAINT "app_record_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "app_record" DROP CONSTRAINT "app_record_app_id_market_app_id_fk";
--> statement-breakpoint
ALTER TABLE "app_record" ADD CONSTRAINT "app_record_user_id_app_id_installation_user_id_app_id_fk" FOREIGN KEY ("user_id","app_id") REFERENCES "public"."installation"("user_id","app_id") ON DELETE cascade ON UPDATE cascade;