ALTER TABLE "shopping_items" ADD COLUMN "quantity_spec_version" integer;--> statement-breakpoint
ALTER TABLE "shopping_items" ADD COLUMN "quantity_kind" text;--> statement-breakpoint
ALTER TABLE "shopping_items" ADD COLUMN "quantity_amount" numeric(12, 3);--> statement-breakpoint
ALTER TABLE "shopping_items" ADD COLUMN "quantity_unit" text;--> statement-breakpoint
ALTER TABLE "shopping_items" ADD COLUMN "quantity_container" text;--> statement-breakpoint
ALTER TABLE "shopping_items" ADD COLUMN "quantity_content_amount" numeric(12, 3);--> statement-breakpoint
ALTER TABLE "shopping_items" ADD COLUMN "quantity_content_unit" text;--> statement-breakpoint
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_items_quantity_check" CHECK ((
    (quantity_spec_version IS NULL AND quantity_kind IS NULL AND quantity_amount IS NULL AND quantity_unit IS NULL AND quantity_container IS NULL AND quantity_content_amount IS NULL AND quantity_content_unit IS NULL)
    OR (quantity_spec_version = 1 AND quantity IS NOT NULL AND (
      (quantity_kind = 'unit' AND quantity_amount IS NOT NULL AND quantity_amount = trunc(quantity_amount) AND quantity_unit IS NULL AND quantity_container IS NULL AND quantity_content_amount IS NULL AND quantity_content_unit IS NULL)
      OR (quantity_kind = 'measure' AND quantity_amount IS NOT NULL AND quantity_unit IN ('g','kg','ml','litre') AND quantity_container IS NULL AND quantity_content_amount IS NULL AND quantity_content_unit IS NULL)
      OR (quantity_kind = 'container' AND quantity_unit IS NULL AND quantity_container IN ('package','jar','bottle','can','bag','box','bulk') AND (quantity_amount IS NULL OR quantity_amount = trunc(quantity_amount)) AND (
        (quantity_content_amount IS NULL AND quantity_content_unit IS NULL)
        OR (quantity_container <> 'bulk' AND quantity_content_amount IS NOT NULL AND quantity_content_unit IN ('g','kg','ml','litre','unit') AND (quantity_content_unit <> 'unit' OR quantity_content_amount = trunc(quantity_content_amount)))
      ))
    ) AND (quantity_amount IS NULL OR quantity_amount BETWEEN 0.001 AND 999999999.999)
      AND (quantity_content_amount IS NULL OR quantity_content_amount BETWEEN 0.001 AND 999999999.999))
  ) IS TRUE);
--> statement-breakpoint
CREATE FUNCTION guard_shopping_quantity_text_v1() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.quantity_spec_version IS NOT NULL
    AND NEW.quantity IS DISTINCT FROM OLD.quantity
    AND ROW(NEW.quantity_spec_version, NEW.quantity_kind, NEW.quantity_amount, NEW.quantity_unit, NEW.quantity_container, NEW.quantity_content_amount, NEW.quantity_content_unit)
      IS NOT DISTINCT FROM ROW(OLD.quantity_spec_version, OLD.quantity_kind, OLD.quantity_amount, OLD.quantity_unit, OLD.quantity_container, OLD.quantity_content_amount, OLD.quantity_content_unit)
  THEN
    RAISE EXCEPTION 'SHOPPING_QUANTITY_CONFLICT' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER shopping_quantity_text_guard_v1 BEFORE UPDATE ON shopping_items
FOR EACH ROW EXECUTE FUNCTION guard_shopping_quantity_text_v1();
