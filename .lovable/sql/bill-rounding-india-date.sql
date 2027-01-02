-- 1. What a customer owes uses the whole-rupee total printed on each bill, so no paise stay due.
-- 2. "Today" for purchases and supplier payments is the date in India, not the UTC date.
-- Only functions are added or replaced. No saved entry is changed.

CREATE FUNCTION public.stockbook_customer_outstanding(p_customer uuid,p_owner uuid) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(sum(x.amount),0) FROM (
  -- One bill = same customer and bill number, as on the printed invoice; no number = the entry alone.
  SELECT round(sum(round(CASE WHEN e.kind='sales' THEN e.total_amount ELSE e.payment_amount END+e.gst_amount,2))) AS amount
  FROM public.trading_entries e
  WHERE e.customer_id=p_customer AND e.owner_id=p_owner AND e.deleted_at IS NULL AND e.kind IN ('sales','sale_charges')
  GROUP BY coalesce(nullif(e.bill_no,''),e.id::text)
  UNION ALL
  SELECT CASE WHEN e.kind='returns' THEN -round(e.total_amount+e.gst_amount,2)
   WHEN e.kind='payments' THEN CASE WHEN e.direction='in' THEN -e.total_amount ELSE e.total_amount END
   WHEN e.kind IN ('discounts','write_offs') THEN -e.payment_amount
   WHEN e.kind='balance_adjustments' THEN CASE WHEN e.direction='out' THEN e.payment_amount ELSE -e.payment_amount END ELSE 0 END
  FROM public.trading_entries e
  WHERE e.customer_id=p_customer AND e.owner_id=p_owner AND e.deleted_at IS NULL AND e.kind NOT IN ('sales','sale_charges')
 ) x
$$;
-- Used only inside the two functions below, which check who is asking.
REVOKE ALL ON FUNCTION public.stockbook_customer_outstanding(uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.stockbook_customer_balances(p_query text DEFAULT '',p_offset integer DEFAULT 0) RETURNS TABLE(id uuid,name text,outstanding numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT c.id,c.name,public.stockbook_customer_outstanding(c.id,c.created_by)
 FROM public.customers c WHERE c.created_by=(select public.stockbook_owner_id()) AND c.deleted_at IS NULL AND c.name ILIKE '%'||p_query||'%'
 ORDER BY c.name,c.id LIMIT 25 OFFSET greatest(0,p_offset)
$$;

CREATE OR REPLACE FUNCTION public.stockbook_customer_credit(p_customer uuid) RETURNS TABLE(credit_limit numeric,outstanding numeric,credit_days integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT c.credit_limit,public.stockbook_customer_outstanding(c.id,c.created_by),c.credit_days
 FROM public.customers c WHERE c.id=p_customer AND c.created_by=(select public.stockbook_owner_id()) AND c.deleted_at IS NULL
$$;

CREATE OR REPLACE FUNCTION public.stockbook_save_purchase(p_id uuid, p_data jsonb, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE o uuid:=public.stockbook_owner_id(); p public.purchases; v_id uuid; typ text:=p_data->>'purchase_type'; curr text:=p_data->>'currency'; fx numeric:=(p_data->>'exchange_rate')::numeric;
 method text:=p_data->>'allocation_method'; ch jsonb:=coalesce(p_data->'charges','{}'); extra numeric; invoice numeric:=0; qtysum numeric:=0; manual numeric:=0; allocated numeric:=0; share numeric; line jsonb; i public.items; supplier public.suppliers; n integer:=0; count_lines integer;
BEGIN
 IF o IS NULL OR (NOT public.stockbook_is_owner() AND NOT public.stockbook_permission('purchases')) THEN RAISE EXCEPTION 'Purchase permission required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o::text,0));
 IF p_id IS NOT NULL THEN p:=public.stockbook_purchase_access(p_id,'edit_own');
 IF p.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Restore purchase before editing'; END IF;
 IF EXISTS(SELECT 1 FROM public.purchase_charge_additions WHERE purchase_id=p_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'After later bills, use Add charges; purchase lines are locked'; END IF;END IF;
 IF typ NOT IN ('indian','import') OR method NOT IN ('value','quantity','manual') OR curr NOT IN ('INR','CNY','USD') OR fx IS NULL OR fx<=0 OR fx::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Choose a valid type, currency, exchange rate and split'; END IF;
 IF (typ='indian' AND (curr<>'INR' OR fx<>1)) OR (typ='import' AND curr NOT IN ('CNY','USD')) THEN RAISE EXCEPTION 'Indian invoices use INR; imports use CNY or USD'; END IF;
 IF (p_data->>'purchase_date')::date>(now() AT TIME ZONE 'Asia/Kolkata')::date OR p_data->>'purchase_date' IS NULL THEN RAISE EXCEPTION 'Purchase date must be today or earlier'; END IF;
 SELECT * INTO supplier FROM public.suppliers WHERE id=(p_data->>'supplier_id')::uuid AND created_by=o AND deleted_at IS NULL; IF NOT FOUND THEN RAISE EXCEPTION 'Choose an available supplier'; END IF;
 IF jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines)<1 OR jsonb_array_length(p_lines)>100 THEN RAISE EXCEPTION 'A purchase needs 1 to 100 lines'; END IF;
 extra:=public.stockbook_purchase_charge_total(typ,ch);count_lines:=jsonb_array_length(p_lines);
 FOR line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
 IF (line->>'quantity')::numeric IS NULL OR (line->>'quantity')::numeric<=0 OR (line->>'rate')::numeric IS NULL OR (line->>'rate')::numeric<0 OR (line->>'quantity')::numeric::text IN ('NaN','Infinity','-Infinity') OR (line->>'rate')::numeric::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Lines need positive quantity and nonnegative rate'; END IF;
 invoice:=invoice+round((line->>'quantity')::numeric*(line->>'rate')::numeric*fx,2);qtysum:=qtysum+(line->>'quantity')::numeric;
 IF method='manual' THEN IF (line->>'manual_extra')::numeric IS NULL OR (line->>'manual_extra')::numeric<0 OR (line->>'manual_extra')::numeric::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Manual split needs nonnegative amounts'; END IF;manual:=manual+round((line->>'manual_extra')::numeric,2); END IF;
 END LOOP;
 IF method='manual' AND manual<>extra THEN RAISE EXCEPTION 'Manual split must equal total extra charges'; END IF;
 IF method='value' AND invoice=0 AND extra>0 THEN RAISE EXCEPTION 'Use quantity split for zero-value goods'; END IF;
 IF p_id IS NULL THEN
 INSERT INTO public.purchases(purchase_date,due_date,supplier_id,supplier_name,purchase_type,currency,exchange_rate,notes,allocation_method,charges,invoice_amount,initial_extra)
 VALUES((p_data->>'purchase_date')::date,nullif(p_data->>'due_date','')::date,supplier.id,supplier.name,typ,curr,fx,coalesce(p_data->>'notes',''),method,ch,invoice,extra) RETURNING id INTO v_id;
 ELSE v_id:=p_id;
 UPDATE public.purchases SET purchase_date=(p_data->>'purchase_date')::date,due_date=nullif(p_data->>'due_date','')::date,supplier_id=supplier.id,supplier_name=supplier.name,purchase_type=typ,currency=curr,exchange_rate=fx,notes=coalesce(p_data->>'notes',''),allocation_method=method,charges=ch,invoice_amount=invoice,initial_extra=extra,updated_at=now() WHERE id=v_id;
 UPDATE public.purchase_lines SET deleted_at=now(),deleted_by=auth.uid(),updated_at=now() WHERE purchase_id=v_id AND deleted_at IS NULL;
 END IF;
 FOR line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
 n:=n+1; SELECT * INTO i FROM public.items WHERE id=(line->>'item_id')::uuid AND created_by=o AND deleted_at IS NULL AND is_active; IF NOT FOUND THEN RAISE EXCEPTION 'Choose an available workspace item'; END IF;
 share:=CASE WHEN method='manual' THEN round((line->>'manual_extra')::numeric,2) WHEN n=count_lines THEN extra-allocated WHEN method='quantity' THEN trunc(extra*(line->>'quantity')::numeric/qtysum,2) WHEN invoice>0 THEN trunc(extra*round((line->>'quantity')::numeric*(line->>'rate')::numeric*fx,2)/invoice,2) ELSE 0 END;
 allocated:=allocated+share;
 INSERT INTO public.purchase_lines(purchase_id,owner_id,position,item_id,item_name,unit,quantity,rate,base_amount,allocated_extra)
 VALUES(v_id,o,n,i.id,i.name,i.unit,(line->>'quantity')::numeric,(line->>'rate')::numeric,round((line->>'quantity')::numeric*(line->>'rate')::numeric*fx,2),share);
 END LOOP; RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.stockbook_purchase_payment(p_id uuid, p_date date, p_amount numeric, p_notes text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p public.purchases; pay uuid; o uuid:=public.stockbook_owner_id();
BEGIN
 IF o IS NULL OR (NOT public.stockbook_is_owner() AND NOT public.stockbook_permission('payments')) THEN RAISE EXCEPTION 'Payment permission required'; END IF;
 SELECT * INTO p FROM public.purchases WHERE id=p_id AND owner_id=o FOR UPDATE;
 IF NOT FOUND OR p.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Available purchase required'; END IF;
 IF p_date IS NULL OR p_date>(now() AT TIME ZONE 'Asia/Kolkata')::date OR p_amount IS NULL OR p_amount<=0 OR p_amount::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Enter a positive amount and a payment date today or earlier'; END IF;
 INSERT INTO public.purchase_payments(purchase_id,owner_id,payment_date,amount,notes) VALUES(p_id,o,p_date,round(p_amount,2),coalesce(p_notes,'')) RETURNING id INTO pay;RETURN pay;
END $function$;

CREATE OR REPLACE FUNCTION public.stockbook_purchase_stats()
 RETURNS TABLE(invoice_total numeric, landed_total numeric, paid_total numeric, pending_total numeric, overdue_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
 SELECT coalesce(sum(invoice_amount),0),coalesce(sum(invoice_amount+extra_total),0),coalesce(sum(amount_paid),0),coalesce(sum(pending_amount),0),count(*) FILTER(WHERE due_date<(now() AT TIME ZONE 'Asia/Kolkata')::date AND pending_amount>0)
 FROM public.purchase_summary WHERE deleted_at IS NULL AND owner_id=(select public.stockbook_owner_id())
$function$;
