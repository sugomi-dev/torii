CREATE TABLE "users" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "users_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"github_id" bigint,
	"login" text NOT NULL,
	"is_owner" boolean DEFAULT false NOT NULL,
	"joined_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_github_id_key" UNIQUE("github_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "one_owner" ON "users" USING btree ("is_owner") WHERE "users"."is_owner";
--> statement-breakpoint
-- What a Torii with a single user had becomes the owner's. The name is filled in when the server starts.
INSERT INTO "users" ("login", "is_owner", "joined_at") SELECT 'owner', true, now()
  WHERE EXISTS (SELECT FROM "settings") OR EXISTS (SELECT FROM "sessions") OR EXISTS (SELECT FROM "pulls") OR EXISTS (SELECT FROM "runs");
--> statement-breakpoint
DROP INDEX "runs_by_date";
--> statement-breakpoint
DROP INDEX "one_open_run_per_pull";
--> statement-breakpoint
ALTER TABLE "settings" DROP CONSTRAINT "settings_pkey";
--> statement-breakpoint
ALTER TABLE "follows" DROP CONSTRAINT "follows_pkey";
--> statement-breakpoint
ALTER TABLE "pulls" DROP CONSTRAINT "pulls_pkey";
--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "user_id" integer;
--> statement-breakpoint
UPDATE "settings" SET "user_id" = (SELECT "id" FROM "users");
--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "user_id" integer;
--> statement-breakpoint
UPDATE "sessions" SET "user_id" = (SELECT "id" FROM "users");
--> statement-breakpoint
ALTER TABLE "sessions" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "pulls" ADD COLUMN "user_id" integer;
--> statement-breakpoint
UPDATE "pulls" SET "user_id" = (SELECT "id" FROM "users");
--> statement-breakpoint
ALTER TABLE "pulls" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "user_id" integer;
--> statement-breakpoint
UPDATE "runs" SET "user_id" = (SELECT "id" FROM "users");
--> statement-breakpoint
ALTER TABLE "runs" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "follows" ADD COLUMN "user_id" integer;
--> statement-breakpoint
UPDATE "follows" SET "user_id" = (SELECT "id" FROM "users");
--> statement-breakpoint
ALTER TABLE "follows" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_pkey" PRIMARY KEY("user_id","key");
--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "pulls" ADD CONSTRAINT "pulls_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "runs_by_date" ON "runs" USING btree ("user_id","created_at" DESC NULLS FIRST);
--> statement-breakpoint
CREATE UNIQUE INDEX "one_open_run_per_pull" ON "runs" USING btree ("user_id","repo","number") WHERE "runs"."status" IN ('running', 'waiting');
--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_pkey" PRIMARY KEY("user_id","repo","number");
--> statement-breakpoint
ALTER TABLE "pulls" ADD CONSTRAINT "pulls_pkey" PRIMARY KEY("user_id","repo","number");
