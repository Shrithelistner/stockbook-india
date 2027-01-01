-- StockBook: one migration in two parts. Part A: own units, categories and stock by colour.
-- Part B: no 24 hour limit for staff, and LR number on any sale. The parts share no function.

-- PART A =======================================================================================
-- StockBook: your own selling units and category list, and stock by colour inside one item.
-- Written and tested outside Lovable against migrations 0000-0020. Apply exactly as written.
-- Only adds things: no existing row is changed or deleted.

-- 1. Selling units and categories ---------------------------------------------------------------
-- Any short unit name is allowed (line, box, roll ...), instead of the five fixed ones.
ALTER TABLE public.items DROP CONSTRAINT items_unit_check;
ALTER TABLE public.items ADD CONSTRAINT items_unit_check CHECK (unit = trim(unit) AND length(unit) BETWEEN 1 AND 20);

-- The owner's own lists. Empty (NULL) means the app's starting list. Removing a name from a list
-- never touches items that already use it.
ALTER TABLE public.company_settings
  ADD COLUMN item_units text[] CHECK (cardinality(item_units) BETWEEN 1 AND 100),
  ADD COLUMN item_categories text[] CHECK (cardinality(item_categories) <= 200);

-- 2. Colours ------------------------------------------------------------------------------------
-- items.colours: [{"id","name","base"}]. base + recorded movements = packets of that colour now.
-- trading_entries.colours and purchase_lines.colours: [{"id","name","qty"}], a split of the line's
-- quantity. The line's quantity still drives total stock, cost and profit exactly as before.
ALTER TABLE public.items ADD COLUMN colours jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(colours) = 'array');
ALTER TABLE public.trading_entries ADD COLUMN colours jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(colours) = 'array');
ALTER TABLE public.purchase_lines ADD COLUMN colours jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(colours) = 'array');

-- How much each colour of an item moved, from live sales, purchases, returns and adjustments.
CREATE FUNCTION public.stockbook_colour_moves(p_item uuid)
RETURNS TABLE(colour_id text, moved numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT m.colour_id,sum(m.qty) FROM (
  SELECT c->>'id' AS colour_id,(c->>'qty')::numeric*CASE WHEN t.kind='purchases' OR (t.kind IN ('returns','adjustments') AND t.direction='in') THEN 1 ELSE -1 END AS qty
  FROM public.trading_entries t CROSS JOIN LATERAL jsonb_array_elements(t.colours) c
  WHERE t.item_id=p_item AND t.owner_id=(select public.stockbook_owner_id()) AND t.deleted_at IS NULL AND t.kind IN ('sales','purchases','returns','adjustments')
  UNION ALL
  SELECT c->>'id',(c->>'qty')::numeric
  FROM public.purchase_lines l JOIN public.purchases p ON p.id=l.purchase_id CROSS JOIN LATERAL jsonb_array_elements(l.colours) c
  WHERE l.item_id=p_item AND p.owner_id=(select public.stockbook_owner_id()) AND p.deleted_at IS NULL AND l.deleted_at IS NULL
 ) m GROUP BY m.colour_id
$function$;
REVOKE ALL ON FUNCTION public.stockbook_colour_moves(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_colour_moves(uuid) TO authenticated;

-- Items that have colours, with the stock of each colour now (owner and staff; no costs).
CREATE FUNCTION public.stockbook_item_colours(p_ids uuid[] DEFAULT NULL)
RETURNS TABLE(id uuid, colours jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT i.id,(SELECT jsonb_agg(jsonb_build_object('id',c.v->>'id','name',c.v->>'name','stock',(c.v->>'base')::numeric+coalesce(m.moved,0)) ORDER BY c.n)
   FROM jsonb_array_elements(i.colours) WITH ORDINALITY c(v,n) LEFT JOIN public.stockbook_colour_moves(i.id) m ON m.colour_id=c.v->>'id')
 FROM public.items i WHERE i.created_by=(select public.stockbook_owner_id()) AND i.deleted_at IS NULL AND i.colours<>'[]'::jsonb AND (p_ids IS NULL OR i.id=ANY(p_ids))
 ORDER BY i.id
$function$;
REVOKE ALL ON FUNCTION public.stockbook_item_colours(uuid[]) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_item_colours(uuid[]) TO authenticated;

-- Turns the item form's colour list [{"id"?, "name", "stock"?}] into what is stored. "stock" is what is
-- there now; when it is left out, an existing colour keeps its count, so a sale saved meanwhile counts.
CREATE FUNCTION public.stockbook_read_item_colours(p_item uuid, p_colours jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $function$
DECLARE c jsonb; v_old jsonb:='[]'; v_match jsonb; v_out jsonb:='[]'; v_names text[]:='{}'; v_name text; v_stock numeric; v_moved numeric;
BEGIN
 IF jsonb_typeof(p_colours) IS DISTINCT FROM 'array' OR jsonb_array_length(p_colours)>60 THEN RAISE EXCEPTION 'An item can have up to 60 colours'; END IF;
 IF p_item IS NOT NULL THEN SELECT coalesce(i.colours,'[]') INTO v_old FROM public.items i WHERE i.id=p_item; END IF;
 FOR c IN SELECT * FROM jsonb_array_elements(p_colours) LOOP
  v_name:=trim(coalesce(c->>'name',''));
  IF length(v_name) NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'Each colour needs a name of up to 30 letters'; END IF;
  IF lower(v_name)=ANY(v_names) THEN RAISE EXCEPTION 'The colour % is there twice',v_name; END IF;
  v_names:=v_names||lower(v_name);
  v_stock:=round((c->>'stock')::numeric,3);
  IF v_stock<0 OR v_stock::text IN ('NaN','Infinity') THEN RAISE EXCEPTION 'Colour stock cannot be below 0'; END IF;
  v_match:=NULL; v_moved:=0;
  SELECT o INTO v_match FROM jsonb_array_elements(coalesce(v_old,'[]')) o WHERE o->>'id'=c->>'id';
  IF v_match IS NOT NULL AND v_stock IS NOT NULL THEN
   SELECT m.moved INTO v_moved FROM public.stockbook_colour_moves(p_item) m WHERE m.colour_id=v_match->>'id';
  END IF;
  v_out:=v_out||jsonb_build_array(jsonb_build_object('id',coalesce(v_match->>'id',gen_random_uuid()::text),'name',v_name,
   'base',CASE WHEN v_stock IS NULL THEN coalesce((v_match->>'base')::numeric,0) ELSE v_stock-coalesce(v_moved,0) END));
 END LOOP;
 RETURN v_out;
END $function$;
REVOKE ALL ON FUNCTION public.stockbook_read_item_colours(uuid,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_read_item_colours(uuid,jsonb) TO authenticated;

-- Item save: same as before, and also saves colours when they are sent.
CREATE OR REPLACE FUNCTION public.stockbook_save_item(p_id uuid, p_item jsonb, p_cost numeric)
 RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE v_id uuid; v_colours jsonb;
BEGIN
 IF NOT public.stockbook_is_owner() THEN RAISE EXCEPTION 'Owner access required'; END IF;
 IF p_item ? 'colours' THEN v_colours:=public.stockbook_read_item_colours(p_id,p_item->'colours'); END IF;
 IF p_id IS NULL THEN
  INSERT INTO public.items(name,category,unit,selling_price,opening_stock,low_stock_alert,is_active,hsn_code,gst_rate,colours)
  VALUES(p_item->>'name',p_item->>'category',p_item->>'unit',(p_item->>'selling_price')::numeric,(p_item->>'opening_stock')::numeric,
   (p_item->>'low_stock_alert')::numeric,(p_item->>'is_active')::boolean,coalesce(p_item->>'hsn_code',''),coalesce((p_item->>'gst_rate')::numeric,0),coalesce(v_colours,'[]'))
  RETURNING id INTO v_id;
 ELSE
  UPDATE public.items SET name=p_item->>'name',category=p_item->>'category',unit=p_item->>'unit',selling_price=(p_item->>'selling_price')::numeric,
   opening_stock=(p_item->>'opening_stock')::numeric,low_stock_alert=(p_item->>'low_stock_alert')::numeric,is_active=(p_item->>'is_active')::boolean,
   hsn_code=coalesce(p_item->>'hsn_code',hsn_code),gst_rate=coalesce((p_item->>'gst_rate')::numeric,gst_rate),colours=coalesce(v_colours,colours)
  WHERE id=p_id AND created_by=(select auth.uid()) RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'Item unavailable'; END IF;
 END IF;
 INSERT INTO public.item_costs(item_id,owner_id,opening_cost) VALUES(v_id,(select auth.uid()),p_cost)
 ON CONFLICT(item_id) DO UPDATE SET opening_cost=excluded.opening_cost,updated_at=now();
 RETURN v_id;
END $function$;

-- Checks a line's colour split and fills in the colour names. p_kept: colours already on the saved
-- line, which stay valid even if the colour was later removed from the item.
CREATE FUNCTION public.stockbook_check_colours(p_item uuid, p_owner uuid, p_colours jsonb, p_quantity numeric, p_kept jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c jsonb; v_qty numeric; v_sum numeric:=0; v_name text; v_out jsonb:='[]'; v_seen text[]:='{}'; v_known jsonb;
BEGIN
 IF jsonb_typeof(p_colours) IS DISTINCT FROM 'array' OR jsonb_array_length(p_colours)>60 THEN RAISE EXCEPTION 'Colour split is not valid'; END IF;
 SELECT i.colours INTO v_known FROM public.items i WHERE i.id=p_item AND i.created_by=p_owner;
 FOR c IN SELECT * FROM jsonb_array_elements(p_colours) LOOP
  v_qty:=round((c->>'qty')::numeric,3); v_name:=NULL;
  IF v_qty IS NULL OR v_qty<0 THEN RAISE EXCEPTION 'Colour quantities cannot be below 0'; END IF;
  CONTINUE WHEN v_qty=0;
  SELECT k.v->>'name' INTO v_name FROM jsonb_array_elements(coalesce(v_known,'[]')||coalesce(p_kept,'[]')) WITH ORDINALITY k(v,n) WHERE k.v->>'id'=c->>'id' ORDER BY k.n LIMIT 1;
  IF v_name IS NULL THEN RAISE EXCEPTION 'Choose a colour of this item'; END IF;
  IF (c->>'id')=ANY(v_seen) THEN RAISE EXCEPTION 'The colour % is there twice',v_name; END IF;
  v_seen:=v_seen||(c->>'id'); v_sum:=v_sum+v_qty;
  v_out:=v_out||jsonb_build_array(jsonb_build_object('id',c->>'id','name',v_name,'qty',v_qty));
 END LOOP;
 IF v_sum>p_quantity THEN RAISE EXCEPTION 'The colours add up to more than the quantity'; END IF;
 RETURN v_out;
END $function$;
REVOKE ALL ON FUNCTION public.stockbook_check_colours(uuid,uuid,jsonb,numeric,jsonb) FROM public,anon,authenticated;

-- Sales, returns and stock adjustments. Runs before the existing checks, which stay as they are.
CREATE FUNCTION public.stockbook_entry_colours() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
 NEW.colours:=coalesce(NEW.colours,'[]');
 IF NEW.colours='[]'::jsonb THEN RETURN NEW; END IF;
 IF NEW.item_id IS NULL THEN NEW.colours:='[]'; RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.colours=OLD.colours AND NEW.item_id IS DISTINCT FROM OLD.item_id THEN NEW.colours:='[]'; RETURN NEW; END IF;
  -- Deleting, restoring or editing other details leaves the split alone.
  IF NEW.colours=OLD.colours AND NEW.quantity=OLD.quantity THEN RETURN NEW; END IF;
 END IF;
 NEW.colours:=public.stockbook_check_colours(NEW.item_id,NEW.owner_id,NEW.colours,NEW.quantity,
  CASE WHEN TG_OP='UPDATE' THEN CASE WHEN NEW.item_id=OLD.item_id THEN OLD.colours ELSE '[]'::jsonb END
   -- Saving a whole bill again (an upsert) arrives here as an insert first, so look up the saved line.
   ELSE (SELECT t.colours FROM public.trading_entries t WHERE t.id=NEW.id AND t.owner_id=NEW.owner_id AND t.item_id=NEW.item_id) END);
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.stockbook_entry_colours() FROM public,anon,authenticated;
CREATE TRIGGER entries_colours BEFORE INSERT OR UPDATE ON public.trading_entries FOR EACH ROW EXECUTE FUNCTION public.stockbook_entry_colours();

-- Purchases: saves the bill with the existing function (same checks and permissions), then adds the
-- colour split of each line, all or nothing. Lines may carry "colours": [{"id","qty"}].
CREATE FUNCTION public.stockbook_save_purchase_colours(p_id uuid, p_data jsonb, p_lines jsonb)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_id uuid; r record; v_kept jsonb;
BEGIN
 v_id:=public.stockbook_save_purchase(p_id,p_data,p_lines);
 FOR r IN SELECT l.id,l.owner_id,l.item_id,l.quantity,p.v->'colours' AS colours
  FROM jsonb_array_elements(p_lines) WITH ORDINALITY p(v,n) JOIN public.purchase_lines l ON l.purchase_id=v_id AND l.deleted_at IS NULL AND l.position=p.n
  WHERE jsonb_typeof(p.v->'colours')='array' AND p.v->'colours'<>'[]'::jsonb LOOP
  SELECT coalesce(jsonb_agg(c ORDER BY o.created_at DESC),'[]') INTO v_kept FROM public.purchase_lines o CROSS JOIN LATERAL jsonb_array_elements(o.colours) c
  WHERE o.purchase_id=v_id AND o.item_id=r.item_id AND o.id<>r.id;
  UPDATE public.purchase_lines SET colours=public.stockbook_check_colours(r.item_id,r.owner_id,r.colours,r.quantity,v_kept) WHERE id=r.id;
 END LOOP;
 RETURN v_id;
END $function$;
REVOKE ALL ON FUNCTION public.stockbook_save_purchase_colours(uuid,jsonb,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_save_purchase_colours(uuid,jsonb,jsonb) TO authenticated;

-- Invoices also carry each line's colours. Everything else in this function is unchanged.
CREATE OR REPLACE FUNCTION public.stockbook_invoice_data(p_entry uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_owner uuid:=public.stockbook_owner_id(); e record; v_lines jsonb; v_customer jsonb; v_company jsonb;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Active workspace access required'; END IF;
 SELECT * INTO e FROM public.trading_entries t WHERE t.id=p_entry AND t.owner_id=v_owner AND t.deleted_at IS NULL AND t.kind IN ('sales','sale_charges');
 IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'kind',t.kind,'quantity',t.quantity,'rate',t.rate,'total_amount',t.total_amount,'payment_amount',t.payment_amount,
   'gst_rate',t.gst_rate,'gst_amount',t.gst_amount,'charge_type',t.charge_type,'entry_date',t.entry_date,'bill_no',t.bill_no,
   'transport_name',t.transport_name,'bilty_no',t.bilty_no,'item_name',i.name,'item_unit',i.unit,'hsn_code',i.hsn_code,'colours',t.colours)
   ORDER BY CASE WHEN t.kind='sales' THEN 0 ELSE 1 END, t.created_at, t.id),'[]'::jsonb)
 INTO v_lines
 FROM public.trading_entries t LEFT JOIN public.items i ON i.id=t.item_id
 WHERE t.owner_id=v_owner AND t.deleted_at IS NULL AND t.kind IN ('sales','sale_charges')
   AND CASE WHEN e.bill_no IS NOT NULL THEN t.bill_no=e.bill_no AND t.customer_id IS NOT DISTINCT FROM e.customer_id ELSE t.id=e.id END;
 SELECT jsonb_build_object('name',c.name,'phone',c.phone,'gstin',c.gstin,'state_id',c.state_id,'state_name',s.name,'city_name',ci.name)
 INTO v_customer FROM public.customers c LEFT JOIN public.states s ON s.id=c.state_id LEFT JOIN public.cities ci ON ci.id=c.city_id
 WHERE c.id=e.customer_id AND c.created_by=v_owner;
 SELECT jsonb_build_object('company_name',k.company_name,'address',k.address,'phone',k.phone,'email',k.email,'gstin',k.gstin,'state_id',k.state_id,'state_name',s.name)
 INTO v_company FROM public.company_settings k LEFT JOIN public.states s ON s.id=k.state_id WHERE k.owner_id=v_owner;
 RETURN jsonb_build_object('lines',v_lines,'customer',coalesce(v_customer,'{}'::jsonb),'company',coalesce(v_company,'{}'::jsonb));
END $function$;

-- PART B =======================================================================================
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
