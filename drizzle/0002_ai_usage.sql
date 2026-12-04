CREATE TABLE "ai_usage" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"step" text NOT NULL,
	"model" text NOT NULL,
	"attempts" integer NOT NULL,
	"billed_attempts" integer NOT NULL,
	"stop_reason" text,
	"meal_id" text,
	"visitor" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"max_attempt_output_tokens" integer NOT NULL,
	"cache_write_tokens" integer NOT NULL,
	"cache_read_tokens" integer NOT NULL,
	"cost_usd" double precision
);
--> statement-breakpoint
ALTER TABLE "ai_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "ai_usage_at" ON "ai_usage" USING btree ("at");--> statement-breakpoint
CREATE INDEX "ai_usage_meal_id" ON "ai_usage" USING btree ("meal_id");