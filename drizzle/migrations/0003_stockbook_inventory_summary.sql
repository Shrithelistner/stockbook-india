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
    COALESCE(sum(opening_stock * selling_price) FILTER (WHERE is_active), 0) AS opening_inventory_value
  FROM public.items
  WHERE deleted_at IS NULL
    AND created_by = (select auth.uid());
$$;
REVOKE ALL ON FUNCTION public.stockbook_item_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stockbook_item_stats() TO authenticated, service_role;