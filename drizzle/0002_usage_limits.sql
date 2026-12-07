ALTER TABLE "usage_events" ADD COLUMN "mode" text DEFAULT 'fast' NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "cost_micros" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "usage_created_idx" ON "usage_events" USING btree ("created_at");--> statement-breakpoint
UPDATE "usage_events" SET "mode" = 'think' WHERE "model" = 'deepseek-reasoner';--> statement-breakpoint
UPDATE "usage_events" SET "cost_micros" = ROUND(
  GREATEST("input_tokens" - "cached_tokens", 0) * (CASE WHEN "model" = 'deepseek-reasoner' THEN 1.32 ELSE 0.30 END)
  + "cached_tokens" * (CASE WHEN "model" = 'deepseek-reasoner' THEN 0.13 ELSE 0.03 END)
  + "output_tokens" * (CASE WHEN "model" = 'deepseek-reasoner' THEN 3.96 ELSE 1.20 END));
