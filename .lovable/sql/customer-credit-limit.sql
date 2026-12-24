-- StockBook: credit limit per customer, with a warning on the sales form (owner and staff).
-- Written and tested outside Lovable against migrations 0000-0019. Apply exactly as written.

-- 0 means no limit.
ALTER TABLE public.customers
  ADD COLUMN credit_limit numeric(14,2) NOT NULL DEFAULT 0 CHECK (credit_limit >= 0);

-- What the sales form needs to warn: the limit, what the customer owes now, and how old their
-- oldest unpaid sale is (days since the first sale not covered by later payments and credits).
-- Staff get these numbers only, not the customer's other details.
CREATE FUNCTION public.stockbook_customer_credit(p_customer uuid)
RETURNS TABLE(credit_limit numeric, outstanding numeric, credit_days integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT c.credit_limit,
  coalesce((SELECT sum(CASE WHEN e.kind='sales' THEN e.total_amount+e.gst_amount WHEN e.kind='returns' THEN -(e.total_amount+e.gst_amount)
    WHEN e.kind='sale_charges' THEN e.payment_amount+e.gst_amount
    WHEN e.kind='payments' THEN CASE WHEN e.direction='in' THEN -e.total_amount ELSE e.total_amount END
    WHEN e.kind IN ('discounts','write_offs') THEN -e.payment_amount
    WHEN e.kind='balance_adjustments' THEN CASE WHEN e.direction='out' THEN e.payment_amount ELSE -e.payment_amount END ELSE 0 END)
   FROM public.trading_entries e WHERE e.customer_id=c.id AND e.owner_id=c.created_by AND e.deleted_at IS NULL),0),
  c.credit_days
 FROM public.customers c
 WHERE c.id=p_customer AND c.created_by=(select public.stockbook_owner_id()) AND c.deleted_at IS NULL
$function$;
REVOKE ALL ON FUNCTION public.stockbook_customer_credit(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_customer_credit(uuid) TO authenticated;
