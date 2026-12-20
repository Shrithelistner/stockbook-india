CREATE OR REPLACE FUNCTION public.stockbook_validate_entry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE v_owner uuid:=public.stockbook_owner_id(); v_owner_role boolean:=public.stockbook_is_owner(); v_archive_only boolean:=false; BEGIN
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
 IF NEW.kind<>'payments' AND (NEW.item_id IS NULL OR NEW.quantity<=0) THEN RAISE EXCEPTION 'An item and positive quantity are required'; END IF;
 IF NEW.kind='sales' AND (NEW.customer_id IS NULL OR NEW.supplier_id IS NOT NULL) THEN RAISE EXCEPTION 'A sale needs one customer'; END IF;
 IF NEW.kind='purchases' AND (NEW.supplier_id IS NULL OR NEW.customer_id IS NOT NULL) THEN RAISE EXCEPTION 'A purchase needs one supplier'; END IF;
 IF NEW.kind IN ('payments','returns') AND ((NEW.customer_id IS NULL)=(NEW.supplier_id IS NULL)) THEN RAISE EXCEPTION 'Choose exactly one customer or supplier'; END IF;
 IF NEW.kind='returns' AND ((NEW.customer_id IS NOT NULL AND NEW.direction<>'in') OR (NEW.supplier_id IS NOT NULL AND NEW.direction<>'out')) THEN RAISE EXCEPTION 'Customer returns come in; supplier returns go out'; END IF;
 IF NEW.kind='payments' AND (NEW.payment_amount<=0 OR NEW.item_id IS NOT NULL OR NEW.quantity<>0 OR NEW.rate<>0) THEN RAISE EXCEPTION 'A payment needs a positive amount and no stock movement'; END IF;
 IF NEW.kind<>'purchases' AND NEW.landed_expense<>0 THEN RAISE EXCEPTION 'Landed expenses apply to purchases only'; END IF;
 NEW.updated_at:=now(); IF TG_OP='UPDATE' AND NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN NEW.deleted_by:=CASE WHEN NEW.deleted_at IS NULL THEN NULL ELSE (select auth.uid()) END; END IF; RETURN NEW;
END $$;
