CREATE TABLE "board" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"image" text,
	"color" text,
	"object_fit" text DEFAULT 'cover',
	"object_position" text DEFAULT 'center',
	"custom_css" text,
	"width" integer DEFAULT 5 NOT NULL,
	"height" integer DEFAULT 5 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "config" (
	"org_id" text PRIMARY KEY NOT NULL,
	"instance_id" text NOT NULL,
	"private_key" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "element" (
	"id" text PRIMARY KEY NOT NULL,
	"board_id" text NOT NULL,
	"slug" text,
	"type" text DEFAULT 'button' NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"image" text,
	"color" text,
	"column_start" integer NOT NULL,
	"column_end" integer NOT NULL,
	"row_start" integer NOT NULL,
	"row_end" integer NOT NULL,
	"object_fit" text DEFAULT 'cover',
	"object_position" text DEFAULT 'center',
	"custom_css" text,
	"target_board_id" text
);
--> statement-breakpoint
CREATE TABLE "media" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"key" text NOT NULL,
	"filename" text NOT NULL,
	"mimetype" text NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"sid" text PRIMARY KEY NOT NULL,
	"data" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tmp_board" (
	"org_id" text NOT NULL,
	"slug" text NOT NULL,
	"color" text,
	"image" text,
	CONSTRAINT "tmp_board_org_id_slug_pk" PRIMARY KEY("org_id","slug")
);
--> statement-breakpoint
CREATE TABLE "tmp_element" (
	"org_id" text NOT NULL,
	"slug" text NOT NULL,
	"text" text,
	"color" text,
	"image" text,
	CONSTRAINT "tmp_element_org_id_slug_pk" PRIMARY KEY("org_id","slug")
);
--> statement-breakpoint
ALTER TABLE "element" ADD CONSTRAINT "element_board_id_board_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."board"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_org_slug_uidx" ON "board" USING btree ("org_id","slug");