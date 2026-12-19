ALTER TABLE public.items
  ADD COLUMN opening_cost numeric(14,2) NOT NULL DEFAULT 0 CHECK (opening_cost >= 0);

ALTER TABLE public.items
  ALTER COLUMN selling_price DROP NOT NULL,
  ALTER COLUMN selling_price DROP DEFAULT;

COMMENT ON COLUMN public.items.selling_price IS 'Optional reference price only; the actual selling rate is entered on each sale.';
COMMENT ON COLUMN public.items.opening_cost IS 'Owner-private opening cost per unit in Indian rupees; used as average cost until purchases exist.';

CREATE OR REPLACE VIEW public.items_catalogue WITH (security_invoker = true) AS
SELECT
  items.id,
  items.name,
  items.category,
  items.unit,
  items.selling_price,
  items.opening_stock,
  items.low_stock_alert,
  items.is_active,
  items.created_by,
  items.created_at,
  items.updated_at,
  items.deleted_at,
  items.deleted_by,
  (items.is_active AND items.low_stock_alert > 0 AND items.opening_stock <= items.low_stock_alert) AS is_low_stock,
  items.opening_cost,
  items.opening_stock AS current_stock,
  items.opening_cost AS average_cost,
  (items.opening_stock * items.opening_cost) AS stock_value
FROM public.items;

GRANT SELECT ON public.items_catalogue TO authenticated;

CREATE OR REPLACE FUNCTION public.stockbook_item_stats()
RETURNS TABLE (active_item_count bigint, low_stock_count bigint, opening_inventory_value numeric)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT
    count(*) FILTER (WHERE is_active) AS active_item_count,
    count(*) FILTER (WHERE is_active AND low_stock_alert > 0 AND opening_stock <= low_stock_alert) AS low_stock_count,
    COALESCE(sum(opening_stock * opening_cost) FILTER (WHERE is_active), 0) AS opening_inventory_value
  FROM public.items
  WHERE deleted_at IS NULL
    AND created_by = (select auth.uid());
$$;

COMMENT ON FUNCTION public.stockbook_item_stats() IS 'Owner-private item counts and stock value; the legacy opening_inventory_value output now returns current stock multiplied by average cost.';
REVOKE ALL ON FUNCTION public.stockbook_item_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stockbook_item_stats() TO authenticated, service_role;