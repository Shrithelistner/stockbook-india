-- StockBook: opening balances and manual balance adjustments for customers and suppliers,
-- and choosing the GST rate on a sales bill line.
-- Written and tested outside Lovable against migrations 0000-0017. Apply exactly as written.

-- 1. Balance adjustments (also used for opening balances) ---------------------------------------
-- Amount in payment_amount, no item. Customer: direction 'out' = they owe more, 'in' = they owe less.
-- Supplier: direction 'in' = you owe them more, 'out' = you owe them less.
ALTER TABLE public.trading_entries
  ADD COLUMN is_opening boolean NOT NULL DEFAULT false,
  ADD COLUMN gst_rate_manual boolean NOT NULL DEFAULT false;
ALTER TABLE public.trading_entries DROP CONSTRAINT trading_entries_kind_check;
ALTER TABLE public.trading_entries ADD CONSTRAINT trading_entries_kind_check
  CHECK (kind IN ('sales','purchases','payments','returns','adjustments','discounts','write_offs','sale_charges','balance_adjustments'));

-- 2. Entry checks (same as before, plus balance adjustments) -------------------------------------
CREATE OR REPLACE FUNCTION public.stockbook_validate_entry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_owner uuid:=public.stockbook_owner_id(); v_owner_role boolean:=public.stockbook_is_owner(); v_archive_only boolean:=false;
  v_money_only boolean:=NEW.kind IN ('payments','discounts','write_offs','sale_charges','balance_adjustments'); v_today date:=(now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
 IF v_owner IS NULL OR NEW.owner_id<>v_owner THEN RAISE EXCEPTION 'Active workspace access required'; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.id<>OLD.id OR NEW.owner_id<>OLD.owner_id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.kind<>OLD.kind THEN RAISE EXCEPTION 'Entry identity and type cannot change'; END IF;
  IF NOT v_owner_role THEN
   IF OLD.created_by<>(select auth.uid()) OR OLD.created_at<=now()-interval '24 hours' OR OLD.created_at>now() THEN RAISE EXCEPTION 'Only your own entries within 24 hours can be changed'; END IF;
   IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
    IF NOT public.stockbook_permission('delete_own') OR NOT public.stockbook_permission(OLD.kind) THEN RAISE EXCEPTION 'Delete permission required'; END IF;
    IF (to_jsonb(NEW)-ARRAY['deleted_at','deleted_by','updated_at','total_amount']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['deleted_at','deleted_by','updated_at','total_amount']) THEN RAISE EXCEPTION 'Archive must not change entry values'; END IF;
   ELSIF NOT public.stockbook_permission('edit_own') OR NOT public.stockbook_permission(OLD.kind) THEN RAISE EXCEPTION 'Edit permission required'; END IF;
  END IF;
 ELSE
  IF NEW.created_by<>(select auth.uid()) OR NEW.created_at<>now() OR NEW.deleted_at IS NOT NULL OR NEW.deleted_by IS NOT NULL THEN RAISE EXCEPTION 'Creator and time must use database defaults'; END IF;
 END IF;
 IF TG_OP='UPDATE' THEN v_archive_only:=NEW.deleted_at IS DISTINCT FROM OLD.deleted_at AND (to_jsonb(NEW)-ARRAY['deleted_at','deleted_by','updated_at','total_amount']) IS NOT DISTINCT FROM (to_jsonb(OLD)-ARRAY['deleted_at','deleted_by','updated_at','total_amount']); END IF;
 IF NOT v_owner_role AND NOT public.stockbook_permission(NEW.kind) THEN RAISE EXCEPTION 'Entry type not permitted'; END IF;
 IF NEW.item_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.items WHERE id=NEW.item_id AND created_by=v_owner AND (deleted_at IS NULL OR v_archive_only)) THEN RAISE EXCEPTION 'Choose an available workspace item'; END IF;
 IF NEW.customer_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.customers WHERE id=NEW.customer_id AND created_by=v_owner AND (deleted_at IS NULL OR v_archive_only)) THEN RAISE EXCEPTION 'Choose an available workspace customer'; END IF;
 IF NEW.supplier_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.suppliers WHERE id=NEW.supplier_id AND created_by=v_owner AND (deleted_at IS NULL OR v_archive_only)) THEN RAISE EXCEPTION 'Choose an available workspace supplier'; END IF;
 IF NEW.salesman_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.salesmen WHERE id=NEW.salesman_id AND created_by=v_owner AND (deleted_at IS NULL OR v_archive_only)) THEN RAISE EXCEPTION 'Choose an available salesman'; END IF;
 IF NEW.salesman_id IS NOT NULL AND NEW.kind NOT IN ('sales','returns','discounts') THEN RAISE EXCEPTION 'A salesman applies to sales, returns and discounts only'; END IF;
 IF NOT v_archive_only AND (NEW.entry_date>v_today OR NEW.entry_date<DATE '2000-01-01') THEN RAISE EXCEPTION 'Entry date cannot be in the future'; END IF;
 IF NEW.bill_no IS NOT NULL THEN NEW.bill_no:=nullif(trim(NEW.bill_no),''); END IF;
 IF NOT v_money_only AND (NEW.item_id IS NULL OR NEW.quantity<=0) THEN RAISE EXCEPTION 'An item and positive quantity are required'; END IF;
 IF NEW.kind='sales' AND (NEW.customer_id IS NULL OR NEW.supplier_id IS NOT NULL) THEN RAISE EXCEPTION 'A sale needs one customer'; END IF;
 IF NEW.kind='purchases' AND (NEW.supplier_id IS NULL OR NEW.customer_id IS NOT NULL) THEN RAISE EXCEPTION 'A purchase needs one supplier'; END IF;
 IF NEW.kind IN ('payments','returns') AND ((NEW.customer_id IS NULL)=(NEW.supplier_id IS NULL)) THEN RAISE EXCEPTION 'Choose exactly one customer or supplier'; END IF;
 IF NEW.kind IN ('discounts','write_offs') AND (NEW.customer_id IS NULL OR NEW.supplier_id IS NOT NULL OR NEW.direction<>'in') THEN RAISE EXCEPTION 'Discounts and write-offs need one customer'; END IF;
 IF NEW.kind='balance_adjustments' AND ((NEW.customer_id IS NULL)=(NEW.supplier_id IS NULL)) THEN RAISE EXCEPTION 'A balance adjustment needs exactly one customer or supplier'; END IF;
 IF NEW.kind='balance_adjustments' AND NOT NEW.is_opening AND length(trim(NEW.notes))<3 THEN RAISE EXCEPTION 'Write a reason for the balance adjustment'; END IF;
 IF NEW.is_opening AND NEW.kind<>'balance_adjustments' THEN RAISE EXCEPTION 'Only a balance adjustment can be an opening balance'; END IF;
 IF NEW.kind='sale_charges' AND (NEW.customer_id IS NULL OR NEW.supplier_id IS NOT NULL OR NEW.direction<>'out' OR NEW.charge_type IS NULL) THEN RAISE EXCEPTION 'Hamali and freight need one customer and a charge type'; END IF;
 IF NEW.kind<>'sale_charges' AND NEW.charge_type IS NOT NULL THEN RAISE EXCEPTION 'A charge type applies to hamali and freight only'; END IF;
 IF NEW.kind NOT IN ('sales','sale_charges') AND (NEW.transport_name<>'' OR NEW.bilty_no<>'') THEN RAISE EXCEPTION 'Transport details apply to sales bills only'; END IF;
 IF NEW.kind='returns' AND ((NEW.customer_id IS NOT NULL AND NEW.direction<>'in') OR (NEW.supplier_id IS NOT NULL AND NEW.direction<>'out')) THEN RAISE EXCEPTION 'Customer returns come in; supplier returns go out'; END IF;
 IF v_money_only AND (NEW.payment_amount<=0 OR NEW.item_id IS NOT NULL OR NEW.quantity<>0 OR NEW.rate<>0) THEN RAISE EXCEPTION 'A payment, discount, write-off or charge needs a positive amount and no stock movement'; END IF;
 IF NEW.kind<>'purchases' AND NEW.landed_expense<>0 THEN RAISE EXCEPTION 'Landed expenses apply to purchases only'; END IF;
 NEW.updated_at:=now(); IF TG_OP='UPDATE' AND NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN NEW.deleted_by:=CASE WHEN NEW.deleted_at IS NULL THEN NULL ELSE (select auth.uid()) END; END IF; RETURN NEW;
END $function$;

-- 3. GST: a rate chosen on the bill line is kept (must be a GST slab); otherwise the item's rate --
CREATE OR REPLACE FUNCTION public.stockbook_entry_gst() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
 IF NEW.with_gst AND NEW.item_id IS NOT NULL AND (NEW.kind='sales' OR (NEW.kind='returns' AND NEW.customer_id IS NOT NULL)) THEN
  -- An existing line keeps the rate it was billed at, unless its item changes or GST is switched on now.
  IF NEW.gst_rate_manual THEN
   -- Rate chosen on the bill line: must be a GST slab; the tax is still worked out from it.
   IF NEW.gst_rate NOT IN (0,0.25,3,5,12,18,28,40) THEN RAISE EXCEPTION 'Choose a valid GST rate (0, 0.25, 3, 5, 12, 18, 28 or 40%%)'; END IF;
  ELSIF TG_OP='INSERT' OR NEW.item_id IS DISTINCT FROM OLD.item_id OR NOT OLD.with_gst OR OLD.gst_rate_manual THEN
   NEW.gst_rate:=NULL;
   -- A return against a GST bill takes back GST at the rate that bill used for this item.
   IF NEW.kind='returns' AND NEW.bill_no IS NOT NULL THEN
    SELECT s.gst_rate INTO NEW.gst_rate FROM public.trading_entries s
    WHERE s.owner_id=NEW.owner_id AND s.kind='sales' AND s.with_gst AND s.deleted_at IS NULL
      AND s.bill_no=trim(NEW.bill_no) AND s.item_id=NEW.item_id AND s.customer_id=NEW.customer_id
    ORDER BY s.created_at DESC LIMIT 1;
   END IF;
   IF NEW.gst_rate IS NULL THEN SELECT i.gst_rate INTO NEW.gst_rate FROM public.items i WHERE i.id=NEW.item_id; END IF;
  ELSE
   NEW.gst_rate:=OLD.gst_rate;
  END IF;
  NEW.gst_rate:=coalesce(NEW.gst_rate,0);
  NEW.gst_amount:=round(NEW.quantity*NEW.rate*NEW.gst_rate/100,2);
 ELSIF NEW.with_gst AND NEW.kind='sale_charges' AND NEW.bill_no IS NOT NULL THEN
  -- Hamali or freight on a GST bill: taxed at the rate of the bill's largest GST line.
  IF TG_OP='INSERT' OR NOT OLD.with_gst OR NEW.bill_no IS DISTINCT FROM OLD.bill_no THEN
   SELECT s.gst_rate INTO NEW.gst_rate FROM public.trading_entries s
   WHERE s.owner_id=NEW.owner_id AND s.kind='sales' AND s.with_gst AND s.deleted_at IS NULL
     AND s.bill_no=trim(NEW.bill_no) AND s.customer_id=NEW.customer_id
   ORDER BY s.total_amount DESC, s.created_at LIMIT 1;
  ELSE
   NEW.gst_rate:=OLD.gst_rate;
  END IF;
  NEW.gst_rate:=coalesce(NEW.gst_rate,0);
  NEW.gst_amount:=round(NEW.payment_amount*NEW.gst_rate/100,2);
 ELSE
  NEW.with_gst:=false; NEW.gst_rate:=0; NEW.gst_amount:=0; NEW.gst_rate_manual:=false;
 END IF;
 RETURN NEW;
END $function$;

-- 4. Balances include adjustments and opening balances ------------------------------------------
CREATE OR REPLACE FUNCTION public.stockbook_customer_balances(p_query text DEFAULT '', p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, name text, outstanding numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT c.id,c.name,coalesce((SELECT sum(CASE WHEN e.kind='sales' THEN e.total_amount+e.gst_amount WHEN e.kind='returns' THEN -(e.total_amount+e.gst_amount)
   WHEN e.kind='sale_charges' THEN e.payment_amount+e.gst_amount
   WHEN e.kind='payments' THEN CASE WHEN e.direction='in' THEN -e.total_amount ELSE e.total_amount END
   WHEN e.kind IN ('discounts','write_offs') THEN -e.payment_amount
   WHEN e.kind='balance_adjustments' THEN CASE WHEN e.direction='out' THEN e.payment_amount ELSE -e.payment_amount END ELSE 0 END)
  FROM public.trading_entries e WHERE e.customer_id=c.id AND e.owner_id=(select public.stockbook_owner_id()) AND e.deleted_at IS NULL),0)
 FROM public.customers c WHERE c.created_by=(select public.stockbook_owner_id()) AND c.deleted_at IS NULL AND c.name ILIKE '%'||p_query||'%'
 ORDER BY c.name,c.id LIMIT 25 OFFSET greatest(0,p_offset)
$function$;

CREATE OR REPLACE FUNCTION public.stockbook_supplier_balances(p_query text DEFAULT ''::text, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, name text, invoice_amount numeric, amount_paid numeric, pending_amount numeric, next_due date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT s.id,s.name,
 coalesce((SELECT sum(p.invoice_amount) FROM public.purchases p WHERE p.supplier_id=s.id AND p.deleted_at IS NULL),0)+coalesce((SELECT sum(CASE WHEN t.kind='purchases' THEN t.total_amount WHEN t.kind='returns' THEN -t.total_amount WHEN t.kind='balance_adjustments' AND t.direction='in' THEN t.payment_amount ELSE 0 END) FROM public.trading_entries t WHERE t.supplier_id=s.id AND t.deleted_at IS NULL),0),
 coalesce((SELECT sum(a.amount) FROM public.purchase_payments a JOIN public.purchases p ON p.id=a.purchase_id WHERE p.supplier_id=s.id AND a.deleted_at IS NULL AND p.deleted_at IS NULL),0)+coalesce((SELECT sum(CASE WHEN t.direction='out' THEN t.payment_amount ELSE -t.payment_amount END) FROM public.trading_entries t WHERE t.supplier_id=s.id AND (t.kind='payments' OR (t.kind='balance_adjustments' AND t.direction='out')) AND t.deleted_at IS NULL),0),
 coalesce((SELECT sum(p.invoice_amount) FROM public.purchases p WHERE p.supplier_id=s.id AND p.deleted_at IS NULL),0)-coalesce((SELECT sum(a.amount) FROM public.purchase_payments a JOIN public.purchases p ON p.id=a.purchase_id WHERE p.supplier_id=s.id AND a.deleted_at IS NULL AND p.deleted_at IS NULL),0)+coalesce((SELECT sum(CASE WHEN t.kind='purchases' THEN t.total_amount WHEN t.kind='returns' THEN -t.total_amount WHEN t.kind='payments' THEN CASE WHEN t.direction='out' THEN -t.payment_amount ELSE t.payment_amount END WHEN t.kind='balance_adjustments' THEN CASE WHEN t.direction='in' THEN t.payment_amount ELSE -t.payment_amount END ELSE 0 END) FROM public.trading_entries t WHERE t.supplier_id=s.id AND t.deleted_at IS NULL),0),
 (SELECT min(p.due_date) FROM public.purchases p WHERE p.supplier_id=s.id AND p.deleted_at IS NULL AND p.invoice_amount>coalesce((SELECT sum(a.amount) FROM public.purchase_payments a WHERE a.purchase_id=p.id AND a.deleted_at IS NULL),0))
 FROM public.suppliers s WHERE s.created_by=(select public.stockbook_owner_id()) AND s.deleted_at IS NULL AND s.name ILIKE '%'||p_query||'%' ORDER BY s.name,s.id LIMIT 25 OFFSET greatest(0,p_offset)
 $function$;
