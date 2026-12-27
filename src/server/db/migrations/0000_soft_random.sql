CREATE TYPE "public"."category" AS ENUM('body', 'lens', 'back', 'viewfinder', 'accessory');--> statement-breakpoint
CREATE TYPE "public"."currency" AS ENUM('USD', 'GBP', 'EUR');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('pending', 'paid', 'failed', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."product_status" AS ENUM('draft', 'active', 'retired');--> statement-breakpoint
CREATE TYPE "public"."region" AS ENUM('US', 'UK', 'EU');--> statement-breakpoint
CREATE TYPE "public"."reservation_source" AS ENUM('stock', 'preorder');--> statement-breakpoint
CREATE TYPE "public"."reservation_status" AS ENUM('active', 'committed', 'released');--> statement-breakpoint
CREATE TABLE "cart_lines" (
	"id" serial PRIMARY KEY NOT NULL,
	"cart_id" text NOT NULL,
	"sku" text NOT NULL,
	"qty" integer NOT NULL,
	"build_id" text,
	"added_unit_amount" integer NOT NULL,
	"added_currency" "currency" NOT NULL,
	CONSTRAINT "cart_lines_one_per_sku_and_build" UNIQUE NULLS NOT DISTINCT("cart_id","sku","build_id"),
	CONSTRAINT "cart_lines_qty_positive" CHECK ("cart_lines"."qty" > 0)
);
--> statement-breakpoint
CREATE TABLE "carts" (
	"id" text PRIMARY KEY NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"region" "region" NOT NULL,
	"promo_code" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drops" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"sku" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"allocation" integer NOT NULL,
	"per_customer_limit" integer NOT NULL,
	CONSTRAINT "drops_sku_unique" UNIQUE("sku"),
	CONSTRAINT "drops_window" CHECK ("drops"."starts_at" < "drops"."ends_at"),
	CONSTRAINT "drops_quantities_positive" CHECK ("drops"."allocation" > 0 and "drops"."per_customer_limit" > 0)
);
--> statement-breakpoint
CREATE TABLE "inventory" (
	"sku" text PRIMARY KEY NOT NULL,
	"on_hand" integer NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "inventory_reserved_within_stock" CHECK ("inventory"."reserved" >= 0 and "inventory"."reserved" <= "inventory"."on_hand")
);
--> statement-breakpoint
CREATE TABLE "order_lines" (
	"order_id" text NOT NULL,
	"line_no" integer NOT NULL,
	"sku" text NOT NULL,
	"qty" integer NOT NULL,
	CONSTRAINT "order_lines_order_id_line_no_pk" PRIMARY KEY("order_id","line_no")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" text PRIMARY KEY NOT NULL,
	"public_token" text NOT NULL,
	"cart_id" text NOT NULL,
	"status" "order_status" NOT NULL,
	"email" text NOT NULL,
	"email_normalized" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "orders_public_token_unique" UNIQUE("public_token")
);
--> statement-breakpoint
CREATE TABLE "preorder_batches" (
	"sku" text PRIMARY KEY NOT NULL,
	"allocation" integer NOT NULL,
	"sold" integer DEFAULT 0 NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	"ship_from" timestamp with time zone NOT NULL,
	"ship_to" timestamp with time zone NOT NULL,
	CONSTRAINT "preorder_within_allocation" CHECK ("preorder_batches"."sold" >= 0 and "preorder_batches"."reserved" >= 0 and "preorder_batches"."sold" + "preorder_batches"."reserved" <= "preorder_batches"."allocation"),
	CONSTRAINT "preorder_ship_window" CHECK ("preorder_batches"."ship_from" <= "preorder_batches"."ship_to")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"category" "category" NOT NULL,
	"status" "product_status" NOT NULL,
	"compatibility" jsonb NOT NULL,
	"specs" jsonb NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "products_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "promotions" (
	"code" text PRIMARY KEY NOT NULL,
	"effect" jsonb NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"minimum" jsonb,
	"regions" jsonb,
	"exclude_drops" boolean NOT NULL,
	"excluded_skus" jsonb
);
--> statement-breakpoint
CREATE TABLE "reservations" (
	"id" serial PRIMARY KEY NOT NULL,
	"cart_id" text NOT NULL,
	"sku" text NOT NULL,
	"qty" integer NOT NULL,
	"source" "reservation_source" NOT NULL,
	"status" "reservation_status" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "reservations_qty_positive" CHECK ("reservations"."qty" > 0)
);
--> statement-breakpoint
CREATE TABLE "variants" (
	"sku" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"options" jsonb NOT NULL,
	"weight_grams" integer NOT NULL,
	"price_usd" integer NOT NULL,
	"price_gbp" integer NOT NULL,
	"price_eur" integer NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "variants_weight_positive" CHECK ("variants"."weight_grams" > 0),
	CONSTRAINT "variants_prices_non_negative" CHECK ("variants"."price_usd" >= 0 and "variants"."price_gbp" >= 0 and "variants"."price_eur" >= 0)
);
--> statement-breakpoint
ALTER TABLE "cart_lines" ADD CONSTRAINT "cart_lines_cart_id_carts_id_fk" FOREIGN KEY ("cart_id") REFERENCES "public"."carts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_lines" ADD CONSTRAINT "cart_lines_sku_variants_sku_fk" FOREIGN KEY ("sku") REFERENCES "public"."variants"("sku") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drops" ADD CONSTRAINT "drops_sku_variants_sku_fk" FOREIGN KEY ("sku") REFERENCES "public"."variants"("sku") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_sku_variants_sku_fk" FOREIGN KEY ("sku") REFERENCES "public"."variants"("sku") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preorder_batches" ADD CONSTRAINT "preorder_batches_sku_variants_sku_fk" FOREIGN KEY ("sku") REFERENCES "public"."variants"("sku") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_cart_id_carts_id_fk" FOREIGN KEY ("cart_id") REFERENCES "public"."carts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_sku_variants_sku_fk" FOREIGN KEY ("sku") REFERENCES "public"."variants"("sku") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variants" ADD CONSTRAINT "variants_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_lines_sku_idx" ON "order_lines" USING btree ("sku");--> statement-breakpoint
CREATE INDEX "orders_email_idx" ON "orders" USING btree ("email_normalized");--> statement-breakpoint
CREATE INDEX "reservations_sku_status_idx" ON "reservations" USING btree ("sku","status");--> statement-breakpoint
CREATE INDEX "reservations_cart_status_idx" ON "reservations" USING btree ("cart_id","status");--> statement-breakpoint
CREATE INDEX "variants_product_id_idx" ON "variants" USING btree ("product_id");