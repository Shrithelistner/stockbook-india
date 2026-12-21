-- Multi-line purchases. All changes use membership-checked atomic RPCs.
CREATE TABLE public.purchases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL DEFAULT public.stockbook_owner_id(),
 created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, deleted_by uuid,
 purchase_date date NOT NULL, due_date date, supplier_id uuid NOT NULL REFERENCES public.suppliers(id), supplier_name text NOT NULL,
 purchase_type text NOT NULL CHECK(purchase_type IN ('indian','import')), currency text NOT NULL CHECK(currency IN ('INR','CNY','USD')),
 exchange_rate numeric NOT NULL CHECK(exchange_rate>0), notes text NOT NULL DEFAULT '', allocation_method text NOT NULL CHECK(allocation_method IN ('value','quantity','manual')),
 charges jsonb NOT NULL DEFAULT '{}', invoice_amount numeric NOT NULL DEFAULT 0, initial_extra numeric NOT NULL DEFAULT 0
);
CREATE INDEX purchases_owner_date_idx ON public.purchases(owner_id,purchase_date DESC,id);
CREATE INDEX purchases_supplier_idx ON public.purchases(supplier_id);
CREATE INDEX purchases_creator_idx ON public.purchases(created_by,created_at);
CREATE TABLE public.purchase_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), purchase_id uuid NOT NULL REFERENCES public.purchases(id), owner_id uuid NOT NULL,
 created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, deleted_by uuid,
 position integer NOT NULL, item_id uuid NOT NULL REFERENCES public.items(id), item_name text NOT NULL, unit text NOT NULL,
 quantity numeric NOT NULL CHECK(quantity>0), rate numeric NOT NULL CHECK(rate>=0), base_amount numeric NOT NULL CHECK(base_amount>=0), allocated_extra numeric NOT NULL CHECK(allocated_extra>=0)
);
CREATE INDEX purchase_lines_purchase_idx ON public.purchase_lines(purchase_id,position);
CREATE INDEX purchase_lines_owner_idx ON public.purchase_lines(owner_id);
CREATE INDEX purchase_lines_item_idx ON public.purchase_lines(item_id);
CREATE TABLE public.purchase_charge_additions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), purchase_id uuid NOT NULL REFERENCES public.purchases(id), owner_id uuid NOT NULL,
 created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, deleted_by uuid,
 charges jsonb NOT NULL, amount numeric NOT NULL CHECK(amount>0), allocation_method text NOT NULL CHECK(allocation_method IN ('value','quantity','manual')), notes text NOT NULL DEFAULT ''
);
CREATE INDEX purchase_additions_purchase_idx ON public.purchase_charge_additions(purchase_id,created_at);
CREATE INDEX purchase_additions_owner_idx ON public.purchase_charge_additions(owner_id);
CREATE TABLE public.purchase_charge_splits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), addition_id uuid NOT NULL REFERENCES public.purchase_charge_additions(id), line_id uuid NOT NULL REFERENCES public.purchase_lines(id), owner_id uuid NOT NULL,
 amount numeric NOT NULL CHECK(amount>=0)
);
CREATE INDEX purchase_splits_addition_idx ON public.purchase_charge_splits(addition_id);
CREATE INDEX purchase_splits_line_idx ON public.purchase_charge_splits(line_id);
CREATE INDEX purchase_splits_owner_idx ON public.purchase_charge_splits(owner_id);
CREATE TABLE public.purchase_payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), purchase_id uuid NOT NULL REFERENCES public.purchases(id), owner_id uuid NOT NULL,
 created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, deleted_by uuid,
 payment_date date NOT NULL, amount numeric NOT NULL CHECK(amount>0), notes text NOT NULL DEFAULT ''
);
CREATE INDEX purchase_payments_purchase_idx ON public.purchase_payments(purchase_id,payment_date);
CREATE INDEX purchase_payments_owner_idx ON public.purchase_payments(owner_id);
CREATE INDEX purchase_payments_creator_idx ON public.purchase_payments(created_by,created_at);
CREATE TABLE public.sale_cost_snapshots (
 entry_id uuid PRIMARY KEY REFERENCES public.trading_entries(id), owner_id uuid NOT NULL, unit_cost numeric NOT NULL, captured_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sale_snapshots_owner_idx ON public.sale_cost_snapshots(owner_id);
GRANT SELECT ON public.purchases, public.purchase_lines,public.purchase_charge_additions,public.purchase_charge_splits,public.purchase_payments TO authenticated;
GRANT SELECT ON public.sale_cost_snapshots TO authenticated;
GRANT ALL ON public.purchases, public.purchase_lines,public.purchase_charge_additions,public.purchase_charge_splits,public.purchase_payments,public.sale_cost_snapshots TO service_role;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_charge_additions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_charge_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_cost_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY purchases_read ON public.purchases FOR SELECT TO authenticated USING(owner_id=(select public.stockbook_owner_id()));
CREATE POLICY purchase_lines_read ON public.purchase_lines FOR SELECT TO authenticated USING(owner_id=(select public.stockbook_owner_id()));
CREATE POLICY purchase_additions_read ON public.purchase_charge_additions FOR SELECT TO authenticated USING(owner_id=(select public.stockbook_owner_id()));
CREATE POLICY purchase_splits_read ON public.purchase_charge_splits FOR SELECT TO authenticated USING(owner_id=(select public.stockbook_owner_id()));
CREATE POLICY purchase_payments_read ON public.purchase_payments FOR SELECT TO authenticated USING(owner_id=(select public.stockbook_owner_id()));
CREATE POLICY sale_snapshots_owner ON public.sale_cost_snapshots FOR SELECT TO authenticated USING(owner_id=(select public.stockbook_owner_id()) AND (select public.stockbook_is_owner()));

-- Private replay helper: date-ordered weighted average, late bills effective when recorded.
CREATE FUNCTION public.stockbook_inventory_replay(p_item uuid,p_owner uuid,p_until timestamptz DEFAULT 'infinity',p_exclude uuid DEFAULT NULL)
RETURNS TABLE(current_stock numeric,average_cost numeric,stock_value numeric) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE s numeric; c numeric; e record; incoming boolean; r numeric;
BEGIN
 SELECT i.opening_stock,coalesce(k.opening_cost,0) INTO s,c FROM public.items i LEFT JOIN public.item_costs k ON k.item_id=i.id WHERE i.id=p_item AND i.created_by=p_owner;
 IF NOT FOUND THEN RETURN; END IF;
 FOR e IN
 SELECT * FROM (
 SELECT t.created_at AS effective_at,t.id AS event_id,t.kind,t.quantity,t.rate*t.quantity+t.landed_expense AS amount,t.direction
 FROM public.trading_entries t WHERE t.item_id=p_item AND t.owner_id=p_owner AND t.deleted_at IS NULL AND t.kind<>'payments' AND (p_exclude IS NULL OR t.id<>p_exclude)
 UNION ALL
 SELECT p.purchase_date::timestamptz,l.id,'purchases',l.quantity,l.base_amount+l.allocated_extra,'in'
 FROM public.purchase_lines l JOIN public.purchases p ON p.id=l.purchase_id WHERE l.item_id=p_item AND p.owner_id=p_owner AND p.deleted_at IS NULL AND l.deleted_at IS NULL
 UNION ALL
 SELECT a.created_at,z.id,'late_charge',0,z.amount,'in'
 FROM public.purchase_charge_splits z JOIN public.purchase_charge_additions a ON a.id=z.addition_id JOIN public.purchase_lines l ON l.id=z.line_id JOIN public.purchases p ON p.id=l.purchase_id
 WHERE l.item_id=p_item AND p.owner_id=p_owner AND p.deleted_at IS NULL AND l.deleted_at IS NULL AND a.deleted_at IS NULL
 ) events WHERE effective_at<=p_until ORDER BY effective_at,event_id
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
END $$;
REVOKE ALL ON FUNCTION public.stockbook_inventory_replay(uuid,uuid,timestamptz,uuid) FROM public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.stockbook_inventory(p_item uuid) RETURNS TABLE(current_stock numeric,average_cost numeric,stock_value numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT * FROM public.stockbook_inventory_replay(p_item,(select public.stockbook_owner_id())) $$;

-- Snapshot at sale entry time; purchase changes never rewrite these owner-private costs.
CREATE FUNCTION public.stockbook_capture_sale_cost() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c numeric;
BEGIN
 IF NEW.kind='sales' AND NOT EXISTS(SELECT 1 FROM public.sale_cost_snapshots WHERE entry_id=NEW.id) THEN
 SELECT average_cost INTO c FROM public.stockbook_inventory_replay(NEW.item_id,NEW.owner_id,NEW.created_at,NEW.id);
 INSERT INTO public.sale_cost_snapshots(entry_id,owner_id,unit_cost) VALUES(NEW.id,NEW.owner_id,coalesce(c,0)) ON CONFLICT DO NOTHING;
 END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.stockbook_capture_sale_cost() FROM public,anon,authenticated;
CREATE TRIGGER capture_sale_cost AFTER INSERT ON public.trading_entries FOR EACH ROW EXECUTE FUNCTION public.stockbook_capture_sale_cost();
INSERT INTO public.sale_cost_snapshots(entry_id,owner_id,unit_cost)
SELECT t.id,t.owner_id,s.average_cost FROM public.trading_entries t CROSS JOIN LATERAL public.stockbook_inventory_replay(t.item_id,t.owner_id,t.created_at,t.id) s WHERE t.kind='sales' ON CONFLICT DO NOTHING;

CREATE FUNCTION public.stockbook_purchase_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN INSERT INTO public.activity_log(entity_type,record_id,action,actor_id,record_owner_id,created_by,old_values,new_values)
VALUES(TG_TABLE_NAME,NEW.id,CASE WHEN TG_OP='INSERT' THEN 'create' ELSE 'update' END,auth.uid(),NEW.owner_id,auth.uid(),CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,to_jsonb(NEW));RETURN NEW;END $$;
REVOKE ALL ON FUNCTION public.stockbook_purchase_audit() FROM public,anon,authenticated;
CREATE TRIGGER purchases_audit AFTER INSERT OR UPDATE ON public.purchases FOR EACH ROW EXECUTE FUNCTION public.stockbook_purchase_audit();
CREATE TRIGGER purchase_lines_audit AFTER INSERT OR UPDATE ON public.purchase_lines FOR EACH ROW EXECUTE FUNCTION public.stockbook_purchase_audit();
CREATE TRIGGER purchase_additions_audit AFTER INSERT OR UPDATE ON public.purchase_charge_additions FOR EACH ROW EXECUTE FUNCTION public.stockbook_purchase_audit();
CREATE TRIGGER purchase_payments_audit AFTER INSERT OR UPDATE ON public.purchase_payments FOR EACH ROW EXECUTE FUNCTION public.stockbook_purchase_audit();

CREATE FUNCTION public.stockbook_purchase_access(p_id uuid,p_action text) RETURNS public.purchases LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.purchases; o uuid:=public.stockbook_owner_id();
BEGIN
 IF o IS NULL THEN RAISE EXCEPTION 'Active workspace access required'; END IF;
 SELECT * INTO p FROM public.purchases WHERE id=p_id AND owner_id=o FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Purchase not found'; END IF;
 IF NOT public.stockbook_is_owner() AND (NOT public.stockbook_permission('purchases') OR NOT public.stockbook_permission(p_action) OR NOT public.stockbook_entry_window(auth.uid(),p.created_by,p.created_at,now())) THEN RAISE EXCEPTION 'Only your own purchases within 24 hours can be changed with permission'; END IF;
 RETURN p;
END $$;
REVOKE ALL ON FUNCTION public.stockbook_purchase_access(uuid,text) FROM public,anon,authenticated;
CREATE FUNCTION public.stockbook_purchase_charge_total(p_type text,p_charges jsonb) RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE k text; v numeric; total numeric:=0;
BEGIN
 IF jsonb_typeof(p_charges)<>'object' THEN RAISE EXCEPTION 'Charges must be named amounts'; END IF;
 FOR k IN SELECT jsonb_object_keys(p_charges) LOOP
 IF NOT (k=ANY(CASE WHEN p_type='import' THEN ARRAY['freight','customs','commission','other'] ELSE ARRAY['transport','hamali','packing','other'] END)) THEN RAISE EXCEPTION 'Charge not valid for purchase type'; END IF;
 v:=(p_charges->>k)::numeric; IF v IS NULL OR v<0 OR v::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Charges must be nonnegative rupee amounts'; END IF;total:=total+round(v,2);
 END LOOP;RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.stockbook_purchase_charge_total(text,jsonb) FROM public,anon,authenticated;

CREATE FUNCTION public.stockbook_save_purchase(p_id uuid,p_data jsonb,p_lines jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
 IF (p_data->>'purchase_date')::date>current_date OR p_data->>'purchase_date' IS NULL THEN RAISE EXCEPTION 'Purchase date must be today or earlier'; END IF;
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
END $$;
REVOKE ALL ON FUNCTION public.stockbook_save_purchase(uuid,jsonb,jsonb) FROM public,anon;GRANT EXECUTE ON FUNCTION public.stockbook_save_purchase(uuid,jsonb,jsonb) TO authenticated;

CREATE FUNCTION public.stockbook_add_purchase_charges(p_id uuid,p_charges jsonb,p_method text,p_manual jsonb,p_notes text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.purchases; extra numeric; denom numeric; share numeric; allocated numeric:=0; n integer:=0; cnt integer; line public.purchase_lines; aid uuid; manual numeric;
BEGIN
 p:=public.stockbook_purchase_access(p_id,'edit_own');PERFORM pg_advisory_xact_lock(hashtextextended(p.owner_id::text,0));
 IF p.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Restore purchase first'; END IF;
 extra:=public.stockbook_purchase_charge_total(p.purchase_type,p_charges); IF extra<=0 OR p_method NOT IN ('value','quantity','manual') THEN RAISE EXCEPTION 'Enter positive charges and a split method'; END IF;
 SELECT count(*),sum(CASE WHEN p_method='quantity' THEN quantity ELSE base_amount END) INTO cnt,denom FROM public.purchase_lines WHERE purchase_id=p_id AND deleted_at IS NULL;
 IF p_method='manual' THEN
 SELECT sum(round((p_manual->>id::text)::numeric,2)) INTO manual FROM public.purchase_lines WHERE purchase_id=p_id AND deleted_at IS NULL;
 IF manual IS DISTINCT FROM extra OR EXISTS(SELECT 1 FROM public.purchase_lines WHERE purchase_id=p_id AND deleted_at IS NULL AND ((p_manual->>id::text) IS NULL OR (p_manual->>id::text)::numeric<0 OR (p_manual->>id::text)::numeric::text IN ('NaN','Infinity','-Infinity'))) THEN RAISE EXCEPTION 'Manual amounts must be nonnegative and equal extra charges'; END IF;
 ELSIF denom=0 THEN RAISE EXCEPTION 'Use quantity split for zero-value goods'; END IF;
 INSERT INTO public.purchase_charge_additions(purchase_id,owner_id,charges,amount,allocation_method,notes) VALUES(p_id,p.owner_id,p_charges,extra,p_method,coalesce(p_notes,'')) RETURNING id INTO aid;
 FOR line IN SELECT * FROM public.purchase_lines WHERE purchase_id=p_id AND deleted_at IS NULL ORDER BY position,id LOOP
 n:=n+1;share:=CASE WHEN p_method='manual' THEN round((p_manual->>line.id::text)::numeric,2) WHEN n=cnt THEN extra-allocated ELSE trunc(extra*(CASE WHEN p_method='quantity' THEN line.quantity ELSE line.base_amount END)/denom,2) END;allocated:=allocated+share;
 INSERT INTO public.purchase_charge_splits(addition_id,line_id,owner_id,amount) VALUES(aid,line.id,p.owner_id,share);
 END LOOP;
 UPDATE public.purchases SET updated_at=now() WHERE id=p_id; RETURN aid;
END $$;
REVOKE ALL ON FUNCTION public.stockbook_add_purchase_charges(uuid,jsonb,text,jsonb,text) FROM public,anon;GRANT EXECUTE ON FUNCTION public.stockbook_add_purchase_charges(uuid,jsonb,text,jsonb,text) TO authenticated;

CREATE FUNCTION public.stockbook_purchase_payment(p_id uuid,p_date date,p_amount numeric,p_notes text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.purchases; pay uuid; o uuid:=public.stockbook_owner_id();
BEGIN
 IF o IS NULL OR (NOT public.stockbook_is_owner() AND NOT public.stockbook_permission('payments')) THEN RAISE EXCEPTION 'Payment permission required'; END IF;
 SELECT * INTO p FROM public.purchases WHERE id=p_id AND owner_id=o FOR UPDATE;
 IF NOT FOUND OR p.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Available purchase required'; END IF;
 IF p_date IS NULL OR p_date>current_date OR p_amount IS NULL OR p_amount<=0 OR p_amount::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Enter a positive amount and a payment date today or earlier'; END IF;
 INSERT INTO public.purchase_payments(purchase_id,owner_id,payment_date,amount,notes) VALUES(p_id,o,p_date,round(p_amount,2),coalesce(p_notes,'')) RETURNING id INTO pay;RETURN pay;
END $$;
REVOKE ALL ON FUNCTION public.stockbook_purchase_payment(uuid,date,numeric,text) FROM public,anon;GRANT EXECUTE ON FUNCTION public.stockbook_purchase_payment(uuid,date,numeric,text) TO authenticated;
CREATE FUNCTION public.stockbook_archive_purchase(p_id uuid,p_restore boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.purchases;
BEGIN p:=public.stockbook_purchase_access(p_id,'delete_own');PERFORM pg_advisory_xact_lock(hashtextextended(p.owner_id::text,0));
 UPDATE public.purchases SET deleted_at=CASE WHEN p_restore THEN NULL ELSE now() END,deleted_by=CASE WHEN p_restore THEN NULL ELSE auth.uid() END,updated_at=now() WHERE id=p_id;END $$;
REVOKE ALL ON FUNCTION public.stockbook_archive_purchase(uuid,boolean) FROM public,anon;GRANT EXECUTE ON FUNCTION public.stockbook_archive_purchase(uuid,boolean) TO authenticated;
CREATE FUNCTION public.stockbook_archive_purchase_payment(p_id uuid,p_restore boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.purchase_payments; o uuid:=public.stockbook_owner_id();
BEGIN SELECT * INTO p FROM public.purchase_payments WHERE id=p_id AND owner_id=o FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
 IF NOT public.stockbook_is_owner() AND (NOT public.stockbook_permission('payments') OR NOT public.stockbook_permission('delete_own') OR NOT public.stockbook_entry_window(auth.uid(),p.created_by,p.created_at,now())) THEN RAISE EXCEPTION 'Only your own payments within 24 hours can be archived'; END IF;
 UPDATE public.purchase_payments SET deleted_at=CASE WHEN p_restore THEN NULL ELSE now() END,deleted_by=CASE WHEN p_restore THEN NULL ELSE auth.uid() END,updated_at=now() WHERE id=p_id;END $$;
REVOKE ALL ON FUNCTION public.stockbook_archive_purchase_payment(uuid,boolean) FROM public,anon;GRANT EXECUTE ON FUNCTION public.stockbook_archive_purchase_payment(uuid,boolean) TO authenticated;

CREATE VIEW public.purchase_summary WITH(security_invoker=true) AS SELECT p.*,
 p.initial_extra+coalesce((SELECT sum(amount) FROM public.purchase_charge_additions a WHERE a.purchase_id=p.id AND a.deleted_at IS NULL),0) AS extra_total,
 coalesce((SELECT sum(amount) FROM public.purchase_payments a WHERE a.purchase_id=p.id AND a.deleted_at IS NULL),0) AS amount_paid,
 p.invoice_amount-coalesce((SELECT sum(amount) FROM public.purchase_payments a WHERE a.purchase_id=p.id AND a.deleted_at IS NULL),0) AS pending_amount
 FROM public.purchases p;
GRANT SELECT ON public.purchase_summary TO authenticated;GRANT ALL ON public.purchase_summary TO service_role;
CREATE FUNCTION public.stockbook_supplier_balances(p_query text DEFAULT '',p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid,name text,invoice_amount numeric,amount_paid numeric,pending_amount numeric,next_due date) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT s.id,s.name,
 coalesce((SELECT sum(p.invoice_amount) FROM public.purchases p WHERE p.supplier_id=s.id AND p.deleted_at IS NULL),0)+coalesce((SELECT sum(CASE WHEN t.kind='purchases' THEN t.total_amount WHEN t.kind='returns' THEN -t.total_amount ELSE 0 END) FROM public.trading_entries t WHERE t.supplier_id=s.id AND t.deleted_at IS NULL),0),
 coalesce((SELECT sum(a.amount) FROM public.purchase_payments a JOIN public.purchases p ON p.id=a.purchase_id WHERE p.supplier_id=s.id AND a.deleted_at IS NULL AND p.deleted_at IS NULL),0)+coalesce((SELECT sum(CASE WHEN t.direction='out' THEN t.payment_amount ELSE -t.payment_amount END) FROM public.trading_entries t WHERE t.supplier_id=s.id AND t.kind='payments' AND t.deleted_at IS NULL),0),
 coalesce((SELECT sum(p.invoice_amount) FROM public.purchases p WHERE p.supplier_id=s.id AND p.deleted_at IS NULL),0)-coalesce((SELECT sum(a.amount) FROM public.purchase_payments a JOIN public.purchases p ON p.id=a.purchase_id WHERE p.supplier_id=s.id AND a.deleted_at IS NULL AND p.deleted_at IS NULL),0)+coalesce((SELECT sum(CASE WHEN t.kind='purchases' THEN t.total_amount WHEN t.kind='returns' THEN -t.total_amount WHEN t.kind='payments' THEN CASE WHEN t.direction='out' THEN -t.payment_amount ELSE t.payment_amount END ELSE 0 END) FROM public.trading_entries t WHERE t.supplier_id=s.id AND t.deleted_at IS NULL),0),
 (SELECT min(p.due_date) FROM public.purchases p WHERE p.supplier_id=s.id AND p.deleted_at IS NULL AND p.invoice_amount>coalesce((SELECT sum(a.amount) FROM public.purchase_payments a WHERE a.purchase_id=p.id AND a.deleted_at IS NULL),0))
 FROM public.suppliers s WHERE s.created_by=(select public.stockbook_owner_id()) AND s.deleted_at IS NULL AND s.name ILIKE '%'||p_query||'%' ORDER BY s.name,s.id LIMIT 25 OFFSET greatest(0,p_offset)
 $$;
REVOKE ALL ON FUNCTION public.stockbook_supplier_balances(text,integer) FROM public,anon;GRANT EXECUTE ON FUNCTION public.stockbook_supplier_balances(text,integer) TO authenticated;
COMMENT ON TABLE public.sale_cost_snapshots IS 'Owner-only locked unit cost at sale entry time; purchase replay and later bills never rewrite historical sale profit.';
COMMENT ON TABLE public.purchase_charge_additions IS 'Additional rupee bills effective at entry time. Full allocated amount capitalizes into positive remaining stock; with no remaining stock it is not capitalized. Original invoice remains unchanged.';
