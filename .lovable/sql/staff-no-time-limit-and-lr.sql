-- StockBook: staff may change and delete their own entries on any day (no 24 hour limit), and may
-- fill in the LR (bilty) number and transport on any sale in the workspace.
-- The owner's edit_own / delete_own / entry type permissions still apply.
-- Written and tested outside Lovable against migrations 0000-0020. Apply exactly as written.

-- 1. Purchases and purchase payments: own records, any day ---------------------------------------
CREATE OR REPLACE FUNCTION public.stockbook_entry_window(p_actor uuid, p_creator uuid, p_created timestamptz, p_now timestamptz)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $function$
 SELECT p_actor=p_creator AND p_created<=p_now
$function$;

-- 2. Entries: own records, any day ---------------------------------------------------------------
ALTER POLICY entries_update ON public.trading_entries
 USING (owner_id=(select public.stockbook_owner_id()) AND ((select public.stockbook_is_owner())
  OR (created_by=(select auth.uid()) AND (select public.stockbook_permission('edit_own') OR public.stockbook_permission('delete_own')))))
 WITH CHECK (owner_id=(select public.stockbook_owner_id()) AND ((select public.stockbook_is_owner()) OR created_by=(select auth.uid())));

-- 3. Entry checks (same as before, without the 24 hours, and allowing LR / transport changes) -----
CREATE OR REPLACE FUNCTION public.stockbook_validate_entry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_owner uuid:=public.stockbook_owner_id(); v_owner_role boolean:=public.stockbook_is_owner(); v_archive_only boolean:=false; v_lr_only boolean:=false;
  v_money_only boolean:=NEW.kind IN ('payments','discounts','write_offs','sale_charges','balance_adjustments'); v_today date:=(now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
 IF v_owner IS NULL OR NEW.owner_id<>v_owner THEN RAISE EXCEPTION 'Active workspace access required'; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.id<>OLD.id OR NEW.owner_id<>OLD.owner_id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.kind<>OLD.kind THEN RAISE EXCEPTION 'Entry identity and type cannot change'; END IF;
  v_lr_only:=OLD.kind IN ('sales','sale_charges') AND OLD.deleted_at IS NULL
   AND (to_jsonb(NEW)-ARRAY['transport_name','bilty_no','updated_at','total_amount']) IS NOT DISTINCT FROM (to_jsonb(OLD)-ARRAY['transport_name','bilty_no','updated_at','total_amount']);
  -- Filling in transport and LR number needs only the sales permission (checked below for every change).
  IF NOT v_owner_role AND NOT v_lr_only THEN
   IF OLD.created_by<>(select auth.uid()) THEN RAISE EXCEPTION 'Only your own entries can be changed'; END IF;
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

-- 4. Fill in the LR number on a sale, whoever entered it ------------------------------------------
-- Direct updates of other people's entries stay blocked; this changes the LR number only.
CREATE FUNCTION public.stockbook_set_bill_lr(p_ids uuid[], p_bilty text)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_owner uuid:=public.stockbook_owner_id(); v_count integer;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Active workspace access required'; END IF;
 IF NOT public.stockbook_is_owner() AND NOT public.stockbook_permission('sales') THEN RAISE EXCEPTION 'Permission to enter sales required'; END IF;
 UPDATE public.trading_entries SET bilty_no=trim(coalesce(p_bilty,''))
 WHERE id=ANY(p_ids) AND owner_id=v_owner AND kind IN ('sales','sale_charges') AND deleted_at IS NULL;
 GET DIAGNOSTICS v_count=ROW_COUNT;
 IF v_count=0 THEN RAISE EXCEPTION 'Sale not found'; END IF;
 RETURN v_count;
END $function$;
REVOKE ALL ON FUNCTION public.stockbook_set_bill_lr(uuid[],text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_set_bill_lr(uuid[],text) TO authenticated;
