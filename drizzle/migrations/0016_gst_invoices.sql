-- StockBook: GST on chosen sales bills, item HSN codes and GST rates, company GST state,
-- and a faster index for stock calculations.
-- Written and tested outside Lovable against migrations 0000-0015. Apply exactly as written.

-- 1. Item HSN code and GST rate -----------------------------------------------------------------
ALTER TABLE public.items
  ADD COLUMN hsn_code text NOT NULL DEFAULT '' CHECK (hsn_code ~ '^[0-9]{0,8}$'),
  ADD COLUMN gst_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK (gst_rate >= 0 AND gst_rate <= 40);

-- Item save keeps working for the old form and also saves the two new fields when sent.
CREATE OR REPLACE FUNCTION public.stockbook_save_item(p_id uuid, p_item jsonb, p_cost numeric)
 RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE v_id uuid;
BEGIN
 IF NOT public.stockbook_is_owner() THEN RAISE EXCEPTION 'Owner access required'; END IF;
 IF p_id IS NULL THEN
  INSERT INTO public.items(name,category,unit,selling_price,opening_stock,low_stock_alert,is_active,hsn_code,gst_rate)
  VALUES(p_item->>'name',p_item->>'category',p_item->>'unit',(p_item->>'selling_price')::numeric,(p_item->>'opening_stock')::numeric,
   (p_item->>'low_stock_alert')::numeric,(p_item->>'is_active')::boolean,coalesce(p_item->>'hsn_code',''),coalesce((p_item->>'gst_rate')::numeric,0))
  RETURNING id INTO v_id;
 ELSE
  UPDATE public.items SET name=p_item->>'name',category=p_item->>'category',unit=p_item->>'unit',selling_price=(p_item->>'selling_price')::numeric,
   opening_stock=(p_item->>'opening_stock')::numeric,low_stock_alert=(p_item->>'low_stock_alert')::numeric,is_active=(p_item->>'is_active')::boolean,
   hsn_code=coalesce(p_item->>'hsn_code',hsn_code),gst_rate=coalesce((p_item->>'gst_rate')::numeric,gst_rate)
  WHERE id=p_id AND created_by=(select auth.uid()) RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'Item unavailable'; END IF;
 END IF;
 INSERT INTO public.item_costs(item_id,owner_id,opening_cost) VALUES(v_id,(select auth.uid()),p_cost)
 ON CONFLICT(item_id) DO UPDATE SET opening_cost=excluded.opening_cost,updated_at=now();
 RETURN v_id;
END $function$;

-- 2. Company GST state (decides CGST+SGST or IGST on an invoice) --------------------------------
ALTER TABLE public.company_settings ADD COLUMN state_id uuid REFERENCES public.states(id);

-- 3. GST on sales bills -------------------------------------------------------------------------
-- The app chooses per bill (with_gst). The database takes the rate from the item and works out the
-- tax, so it cannot be typed wrongly. The customer owes rate x quantity + GST.
ALTER TABLE public.trading_entries
  ADD COLUMN with_gst boolean NOT NULL DEFAULT false,
  ADD COLUMN gst_rate numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN gst_amount numeric(14,2) NOT NULL DEFAULT 0;

CREATE FUNCTION public.stockbook_entry_gst() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
 IF NEW.with_gst AND NEW.item_id IS NOT NULL AND (NEW.kind='sales' OR (NEW.kind='returns' AND NEW.customer_id IS NOT NULL)) THEN
  -- An existing line keeps the rate it was billed at, unless its item changes or GST is switched on now.
  IF TG_OP='INSERT' OR NEW.item_id IS DISTINCT FROM OLD.item_id OR NOT OLD.with_gst THEN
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
 ELSE
  NEW.with_gst:=false; NEW.gst_rate:=0; NEW.gst_amount:=0;
 END IF;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.stockbook_entry_gst() FROM public,anon,authenticated;
CREATE TRIGGER entries_gst BEFORE INSERT OR UPDATE ON public.trading_entries FOR EACH ROW EXECUTE FUNCTION public.stockbook_entry_gst();

-- Balances include GST on GST bills (and on returns against them).
CREATE OR REPLACE FUNCTION public.stockbook_customer_balances(p_query text DEFAULT '', p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, name text, outstanding numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT c.id,c.name,coalesce((SELECT sum(CASE WHEN e.kind='sales' THEN e.total_amount+e.gst_amount WHEN e.kind='returns' THEN -(e.total_amount+e.gst_amount)
   WHEN e.kind='payments' THEN CASE WHEN e.direction='in' THEN -e.total_amount ELSE e.total_amount END
   WHEN e.kind IN ('discounts','write_offs') THEN -e.payment_amount ELSE 0 END)
  FROM public.trading_entries e WHERE e.customer_id=c.id AND e.owner_id=(select public.stockbook_owner_id()) AND e.deleted_at IS NULL),0)
 FROM public.customers c WHERE c.created_by=(select public.stockbook_owner_id()) AND c.deleted_at IS NULL AND c.name ILIKE '%'||p_query||'%'
 ORDER BY c.name,c.id LIMIT 25 OFFSET greatest(0,p_offset)
$function$;

-- Lets staff know whether a customer has a GSTIN (to pre-tick "GST bill"), without showing it.
CREATE FUNCTION public.stockbook_customer_has_gstin(p_customer uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT coalesce((SELECT length(trim(c.gstin))>0 FROM public.customers c WHERE c.id=p_customer AND c.created_by=(select public.stockbook_owner_id())),false)
$function$;
REVOKE ALL ON FUNCTION public.stockbook_customer_has_gstin(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_customer_has_gstin(uuid) TO authenticated;

-- 4. Faster stock calculations: the stock replay reads one item's live entries in date order.
CREATE INDEX trading_entries_item_replay_idx ON public.trading_entries(item_id, entry_date, created_at, id) WHERE deleted_at IS NULL;
