-- StockBook: let staff print invoices and add a new customer while making a sale.
-- Written and tested outside Lovable against migrations 0000-0018. Apply exactly as written.
-- Staff still cannot read the customers, items or company tables directly; these functions return
-- only what an invoice or a new customer needs, and only inside the staff member's own workspace.

-- 1. Everything an invoice needs, for one sales entry's bill -------------------------------------
CREATE FUNCTION public.stockbook_invoice_data(p_entry uuid)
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
   'transport_name',t.transport_name,'bilty_no',t.bilty_no,'item_name',i.name,'item_unit',i.unit,'hsn_code',i.hsn_code)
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
REVOKE ALL ON FUNCTION public.stockbook_invoice_data(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_invoice_data(uuid) TO authenticated;

-- 2. Cities (with their state) to choose from when adding a customer ------------------------------
CREATE FUNCTION public.stockbook_city_options()
RETURNS TABLE(id uuid, name text, state_id uuid, state_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT c.id,c.name,c.state_id,s.name FROM public.cities c JOIN public.states s ON s.id=c.state_id
 WHERE c.created_by=(select public.stockbook_owner_id()) AND c.deleted_at IS NULL ORDER BY c.name,c.id
$function$;
REVOKE ALL ON FUNCTION public.stockbook_city_options() FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_city_options() TO authenticated;

-- 3. Add a new customer from the sales form (owner, or staff allowed to enter sales) --------------
CREATE FUNCTION public.stockbook_quick_add_customer(p_name text, p_phone text, p_city uuid, p_gstin text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_owner uuid:=public.stockbook_owner_id(); v_state uuid; v_id uuid;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Active workspace access required'; END IF;
 IF NOT public.stockbook_is_owner() AND NOT public.stockbook_permission('sales') THEN RAISE EXCEPTION 'Permission to enter sales required'; END IF;
 IF length(trim(coalesce(p_name,'')))=0 THEN RAISE EXCEPTION 'Enter the customer name'; END IF;
 SELECT c.state_id INTO v_state FROM public.cities c WHERE c.id=p_city AND c.created_by=v_owner AND c.deleted_at IS NULL;
 IF v_state IS NULL THEN RAISE EXCEPTION 'Choose a city from the list'; END IF;
 IF EXISTS(SELECT 1 FROM public.customers c WHERE c.created_by=v_owner AND c.deleted_at IS NULL AND lower(trim(c.name))=lower(trim(p_name)) AND c.city_id=p_city) THEN
  RAISE EXCEPTION 'A customer with this name already exists in this city';
 END IF;
 INSERT INTO public.customers(name,phone,city_id,state_id,gstin,created_by)
 VALUES(trim(p_name),coalesce(trim(p_phone),''),p_city,v_state,nullif(upper(trim(coalesce(p_gstin,''))),''),v_owner)
 RETURNING id INTO v_id;
 RETURN v_id;
END $function$;
REVOKE ALL ON FUNCTION public.stockbook_quick_add_customer(text,text,uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_quick_add_customer(text,text,uuid,text) TO authenticated;
