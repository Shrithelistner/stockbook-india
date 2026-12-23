-- StockBook: sale dates, salesmen, sales bill numbers, discounts and bad-debt write-offs,
-- entry names for staff, and saved views on Purchases.
-- Written and tested outside Lovable against migrations 0000-0013. Apply exactly as written.
-- It replaces .lovable/sql/purchase-totals.sql (do not apply that file as well; the app adds the
-- purchase totals itself).

-- 1. New entry fields ---------------------------------------------------------------------------
ALTER TABLE public.trading_entries
  ADD COLUMN entry_date date,
  ADD COLUMN salesman_id uuid REFERENCES public.salesmen(id),
  ADD COLUMN bill_no text;

-- Existing entries keep the India date they were made on. The validation and audit triggers are
-- paused for this one-off fill only (they need a signed-in user, and the fill changes no values).
ALTER TABLE public.trading_entries DISABLE TRIGGER entries_validate;
ALTER TABLE public.trading_entries DISABLE TRIGGER entries_audit;
UPDATE public.trading_entries SET entry_date = (created_at AT TIME ZONE 'Asia/Kolkata')::date WHERE entry_date IS NULL;
ALTER TABLE public.trading_entries ENABLE TRIGGER entries_validate;
ALTER TABLE public.trading_entries ENABLE TRIGGER entries_audit;
ALTER TABLE public.trading_entries
  ALTER COLUMN entry_date SET DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date),
  ALTER COLUMN entry_date SET NOT NULL,
  ADD CONSTRAINT trading_entries_bill_no_check CHECK (bill_no IS NULL OR length(bill_no) BETWEEN 1 AND 40);

-- Discount allowed and bad-debt write-off reduce what a customer owes. The amount goes in payment_amount.
ALTER TABLE public.trading_entries DROP CONSTRAINT trading_entries_kind_check;
ALTER TABLE public.trading_entries ADD CONSTRAINT trading_entries_kind_check
  CHECK (kind IN ('sales','purchases','payments','returns','adjustments','discounts','write_offs'));

CREATE INDEX trading_entries_owner_date_idx ON public.trading_entries(owner_id, entry_date, created_at);
CREATE INDEX trading_entries_salesman_idx ON public.trading_entries(salesman_id) WHERE salesman_id IS NOT NULL;
CREATE INDEX trading_entries_bill_idx ON public.trading_entries(owner_id, bill_no) WHERE bill_no IS NOT NULL;

-- 2. Validation (same rules as before, plus the new fields and entry types) ----------------------
CREATE OR REPLACE FUNCTION public.stockbook_validate_entry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_owner uuid:=public.stockbook_owner_id(); v_owner_role boolean:=public.stockbook_is_owner(); v_archive_only boolean:=false;
  v_money_only boolean:=NEW.kind IN ('payments','discounts','write_offs'); v_today date:=(now() AT TIME ZONE 'Asia/Kolkata')::date;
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
 IF NEW.kind='returns' AND ((NEW.customer_id IS NOT NULL AND NEW.direction<>'in') OR (NEW.supplier_id IS NOT NULL AND NEW.direction<>'out')) THEN RAISE EXCEPTION 'Customer returns come in; supplier returns go out'; END IF;
 IF v_money_only AND (NEW.payment_amount<=0 OR NEW.item_id IS NOT NULL OR NEW.quantity<>0 OR NEW.rate<>0) THEN RAISE EXCEPTION 'A payment, discount or write-off needs a positive amount and no stock movement'; END IF;
 IF NEW.kind<>'purchases' AND NEW.landed_expense<>0 THEN RAISE EXCEPTION 'Landed expenses apply to purchases only'; END IF;
 NEW.updated_at:=now(); IF TG_OP='UPDATE' AND NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN NEW.deleted_by:=CASE WHEN NEW.deleted_at IS NULL THEN NULL ELSE (select auth.uid()) END; END IF; RETURN NEW;
END $function$;

-- 3. Stock replay in entry-date order ------------------------------------------------------------
-- Events sort by (business date, time recorded). Late purchase charges still count from the day they
-- were recorded, so they never change the cost of sales made before them.
CREATE FUNCTION public.stockbook_inventory_replay_at(p_item uuid, p_owner uuid, p_until_date date DEFAULT 'infinity', p_until_at timestamptz DEFAULT 'infinity', p_exclude uuid DEFAULT NULL)
RETURNS TABLE(current_stock numeric, average_cost numeric, stock_value numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE s numeric; c numeric; e record; incoming boolean; r numeric;
BEGIN
 SELECT i.opening_stock,coalesce(k.opening_cost,0) INTO s,c FROM public.items i LEFT JOIN public.item_costs k ON k.item_id=i.id WHERE i.id=p_item AND i.created_by=p_owner;
 IF NOT FOUND THEN RETURN; END IF;
 FOR e IN
 SELECT * FROM (
 SELECT t.entry_date AS eff_date,t.created_at AS eff_at,t.id AS event_id,t.kind,t.quantity,t.rate*t.quantity+t.landed_expense AS amount,t.direction
 FROM public.trading_entries t WHERE t.item_id=p_item AND t.owner_id=p_owner AND t.deleted_at IS NULL AND t.kind IN ('sales','purchases','returns','adjustments') AND (p_exclude IS NULL OR t.id<>p_exclude)
 UNION ALL
 SELECT p.purchase_date,p.created_at,l.id,'purchases',l.quantity,l.base_amount+l.allocated_extra,'in'
 FROM public.purchase_lines l JOIN public.purchases p ON p.id=l.purchase_id WHERE l.item_id=p_item AND p.owner_id=p_owner AND p.deleted_at IS NULL AND l.deleted_at IS NULL
 UNION ALL
 SELECT (a.created_at AT TIME ZONE 'Asia/Kolkata')::date,a.created_at,z.id,'late_charge',0,z.amount,'in'
 FROM public.purchase_charge_splits z JOIN public.purchase_charge_additions a ON a.id=z.addition_id JOIN public.purchase_lines l ON l.id=z.line_id JOIN public.purchases p ON p.id=l.purchase_id
 WHERE l.item_id=p_item AND p.owner_id=p_owner AND p.deleted_at IS NULL AND l.deleted_at IS NULL AND a.deleted_at IS NULL
 ) events WHERE (eff_date,eff_at)<=(p_until_date,p_until_at) ORDER BY eff_date,eff_at,event_id
 LOOP
  IF e.kind='late_charge' THEN
   IF s>0 THEN c:=greatest(0,c+e.amount/s); END IF;
  ELSE
   incoming:=e.kind='purchases' OR (e.kind IN ('returns','adjustments') AND e.direction='in');
   IF incoming THEN
    r:=CASE WHEN e.kind='purchases' THEN e.amount/e.quantity ELSE c END;
    IF greatest(s,0)+e.quantity>0 THEN c:=(greatest(s,0)*c+e.quantity*r)/(greatest(s,0)+e.quantity); END IF;
    s:=s+e.quantity;
   ELSE s:=s-e.quantity; END IF;
  END IF;
 END LOOP;
 RETURN QUERY SELECT s,c,s*c;
END $function$;
REVOKE ALL ON FUNCTION public.stockbook_inventory_replay_at(uuid,uuid,date,timestamptz,uuid) FROM public,anon,authenticated;

-- The old entry point keeps working for every existing caller.
CREATE OR REPLACE FUNCTION public.stockbook_inventory_replay(p_item uuid, p_owner uuid, p_until timestamptz DEFAULT 'infinity', p_exclude uuid DEFAULT NULL)
RETURNS TABLE(current_stock numeric, average_cost numeric, stock_value numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT * FROM public.stockbook_inventory_replay_at(p_item,p_owner,
   CASE WHEN p_until='infinity' THEN 'infinity'::date ELSE (p_until AT TIME ZONE 'Asia/Kolkata')::date END,p_until,p_exclude)
$function$;

-- A sale's cost is the average cost on its entry date, so backdated bills get the right cost.
CREATE OR REPLACE FUNCTION public.stockbook_capture_sale_cost() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c numeric;
BEGIN
 IF NEW.kind='sales' AND NOT EXISTS(SELECT 1 FROM public.sale_cost_snapshots WHERE entry_id=NEW.id) THEN
  SELECT average_cost INTO c FROM public.stockbook_inventory_replay_at(NEW.item_id,NEW.owner_id,NEW.entry_date,NEW.created_at,NEW.id);
  INSERT INTO public.sale_cost_snapshots(entry_id,owner_id,unit_cost) VALUES(NEW.id,NEW.owner_id,coalesce(c,0)) ON CONFLICT DO NOTHING;
 END IF; RETURN NEW;
END $function$;

-- 4. Balances include discounts and write-offs -------------------------------------------------
CREATE OR REPLACE FUNCTION public.stockbook_customer_balances(p_query text DEFAULT '', p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, name text, outstanding numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT c.id,c.name,coalesce((SELECT sum(CASE WHEN e.kind='sales' THEN e.total_amount WHEN e.kind='returns' THEN -e.total_amount
   WHEN e.kind='payments' THEN CASE WHEN e.direction='in' THEN -e.total_amount ELSE e.total_amount END
   WHEN e.kind IN ('discounts','write_offs') THEN -e.payment_amount ELSE 0 END)
  FROM public.trading_entries e WHERE e.customer_id=c.id AND e.owner_id=(select public.stockbook_owner_id()) AND e.deleted_at IS NULL),0)
 FROM public.customers c WHERE c.created_by=(select public.stockbook_owner_id()) AND c.deleted_at IS NULL AND c.name ILIKE '%'||p_query||'%'
 ORDER BY c.name,c.id LIMIT 25 OFFSET greatest(0,p_offset)
$function$;

-- Staff stock list showed opening stock; show the real current stock.
CREATE OR REPLACE FUNCTION public.stockbook_staff_stock(p_query text DEFAULT '', p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, name text, unit text, current_stock numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT i.id,i.name,i.unit,s.current_stock FROM public.items i CROSS JOIN LATERAL public.stockbook_inventory(i.id) s
 WHERE i.created_by=(select public.stockbook_owner_id()) AND i.deleted_at IS NULL AND i.is_active AND public.has_role((select auth.uid()),'staff') AND i.name ILIKE '%'||p_query||'%'
 ORDER BY i.name,i.id LIMIT 25 OFFSET greatest(0,p_offset)
$function$;

-- 5. Names for staff and owner (no phone, city or other customer details) ------------------------
CREATE FUNCTION public.stockbook_entry_names(p_ids uuid[])
RETURNS TABLE(id uuid, item_name text, item_unit text, customer_name text, supplier_name text, salesman_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT e.id,i.name,i.unit,c.name,s.name,m.name FROM public.trading_entries e
 LEFT JOIN public.items i ON i.id=e.item_id LEFT JOIN public.customers c ON c.id=e.customer_id
 LEFT JOIN public.suppliers s ON s.id=e.supplier_id LEFT JOIN public.salesmen m ON m.id=e.salesman_id
 WHERE e.id=ANY(p_ids[1:200]) AND e.owner_id=(select public.stockbook_owner_id())
$function$;

CREATE FUNCTION public.stockbook_salesman_names()
RETURNS TABLE(id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT id,name FROM public.salesmen WHERE created_by=(select public.stockbook_owner_id()) AND deleted_at IS NULL AND is_active ORDER BY name,id
$function$;

CREATE FUNCTION public.stockbook_customer_salesman(p_customer uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT c.default_salesman FROM public.customers c JOIN public.salesmen m ON m.id=c.default_salesman AND m.deleted_at IS NULL AND m.is_active
 WHERE c.id=p_customer AND c.created_by=(select public.stockbook_owner_id())
$function$;

REVOKE ALL ON FUNCTION public.stockbook_entry_names(uuid[]) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_entry_names(uuid[]) TO authenticated;
REVOKE ALL ON FUNCTION public.stockbook_salesman_names() FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_salesman_names() TO authenticated;
REVOKE ALL ON FUNCTION public.stockbook_customer_salesman(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_customer_salesman(uuid) TO authenticated;

-- 6. Saved views on Purchases and Entries -------------------------------------------------------
ALTER TABLE public.saved_views DROP CONSTRAINT saved_views_entity_type_check;
ALTER TABLE public.saved_views ADD CONSTRAINT saved_views_entity_type_check
  CHECK (entity_type IN ('items','customers','suppliers','salesmen','cities','states','activity','purchases','entries'));
