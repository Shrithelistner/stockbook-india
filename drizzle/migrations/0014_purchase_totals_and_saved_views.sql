ALTER TABLE public.saved_views DROP CONSTRAINT saved_views_entity_type_check;
ALTER TABLE public.saved_views ADD CONSTRAINT saved_views_entity_type_check CHECK(entity_type IN ('items','customers','suppliers','salesmen','cities','states','activity','purchases'));
CREATE FUNCTION public.stockbook_purchase_stats() RETURNS TABLE(invoice_total numeric,landed_total numeric,paid_total numeric,pending_total numeric,overdue_count bigint)
LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT coalesce(sum(invoice_amount),0),coalesce(sum(invoice_amount+extra_total),0),coalesce(sum(amount_paid),0),coalesce(sum(pending_amount),0),count(*) FILTER(WHERE due_date<current_date AND pending_amount>0)
 FROM public.purchase_summary WHERE deleted_at IS NULL AND owner_id=(select public.stockbook_owner_id())
$$;
REVOKE ALL ON FUNCTION public.stockbook_purchase_stats() FROM public,anon;GRANT EXECUTE ON FUNCTION public.stockbook_purchase_stats() TO authenticated;
