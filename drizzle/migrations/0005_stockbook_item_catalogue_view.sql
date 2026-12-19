CREATE VIEW public.items_catalogue WITH (security_invoker = true) AS
SELECT items.*, (items.is_active AND items.low_stock_alert > 0 AND items.opening_stock <= items.low_stock_alert) AS is_low_stock
FROM public.items;
GRANT SELECT ON public.items_catalogue TO authenticated;