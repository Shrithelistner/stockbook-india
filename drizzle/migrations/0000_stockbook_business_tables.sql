CREATE TABLE public.states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  is_system boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid,
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);
GRANT SELECT, INSERT, UPDATE ON public.states TO authenticated;
GRANT ALL ON public.states TO service_role;
ALTER TABLE public.states ENABLE ROW LEVEL SECURITY;
CREATE POLICY states_read_available ON public.states FOR SELECT TO authenticated USING (is_system OR created_by = (select auth.uid()));
CREATE POLICY states_insert_owner ON public.states FOR INSERT TO authenticated WITH CHECK (created_by = (select auth.uid()) AND NOT is_system);
CREATE POLICY states_update_owner ON public.states FOR UPDATE TO authenticated USING (created_by = (select auth.uid()) AND NOT is_system) WITH CHECK (created_by = (select auth.uid()) AND NOT is_system);

CREATE TABLE public.salesmen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid,
  UNIQUE (id, created_by),
  CHECK (length(trim(name)) > 0),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);
GRANT SELECT, INSERT, UPDATE ON public.salesmen TO authenticated;
GRANT ALL ON public.salesmen TO service_role;
ALTER TABLE public.salesmen ENABLE ROW LEVEL SECURITY;
CREATE POLICY salesmen_owner_read ON public.salesmen FOR SELECT TO authenticated USING (created_by = (select auth.uid()));
CREATE POLICY salesmen_owner_insert ON public.salesmen FOR INSERT TO authenticated WITH CHECK (created_by = (select auth.uid()));
CREATE POLICY salesmen_owner_update ON public.salesmen FOR UPDATE TO authenticated USING (created_by = (select auth.uid())) WITH CHECK (created_by = (select auth.uid()));
CREATE INDEX salesmen_owner_created_idx ON public.salesmen (created_by, created_at DESC, id);
CREATE UNIQUE INDEX salesmen_owner_name_unique ON public.salesmen (created_by, lower(name)) WHERE deleted_at IS NULL;

CREATE TABLE public.cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  state_id uuid NOT NULL REFERENCES public.states(id),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid,
  UNIQUE (id, state_id, created_by),
  CHECK (length(trim(name)) > 0),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);
GRANT SELECT, INSERT, UPDATE ON public.cities TO authenticated;
GRANT ALL ON public.cities TO service_role;
ALTER TABLE public.cities ENABLE ROW LEVEL SECURITY;
CREATE POLICY cities_owner_read ON public.cities FOR SELECT TO authenticated USING (created_by = (select auth.uid()));
CREATE POLICY cities_owner_insert ON public.cities FOR INSERT TO authenticated WITH CHECK (created_by = (select auth.uid()));
CREATE POLICY cities_owner_update ON public.cities FOR UPDATE TO authenticated USING (created_by = (select auth.uid())) WITH CHECK (created_by = (select auth.uid()));
CREATE INDEX cities_owner_created_idx ON public.cities (created_by, created_at DESC, id);
CREATE INDEX cities_state_id_idx ON public.cities (state_id);
CREATE UNIQUE INDEX cities_owner_state_name_unique ON public.cities (created_by, state_id, lower(name)) WHERE deleted_at IS NULL;

CREATE TABLE public.items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text NOT NULL DEFAULT '',
  unit text NOT NULL DEFAULT 'piece' CHECK (unit IN ('piece', 'dozen', 'kg', 'packet', 'bunch')),
  selling_price numeric(14,2) NOT NULL DEFAULT 0 CHECK (selling_price >= 0),
  opening_stock numeric(14,3) NOT NULL DEFAULT 0 CHECK (opening_stock >= 0),
  low_stock_alert numeric(14,3) NOT NULL DEFAULT 0 CHECK (low_stock_alert >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid,
  CHECK (length(trim(name)) > 0),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);
GRANT SELECT, INSERT, UPDATE ON public.items TO authenticated;
GRANT ALL ON public.items TO service_role;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
CREATE POLICY items_owner_read ON public.items FOR SELECT TO authenticated USING (created_by = (select auth.uid()));
CREATE POLICY items_owner_insert ON public.items FOR INSERT TO authenticated WITH CHECK (created_by = (select auth.uid()));
CREATE POLICY items_owner_update ON public.items FOR UPDATE TO authenticated USING (created_by = (select auth.uid())) WITH CHECK (created_by = (select auth.uid()));
CREATE INDEX items_owner_created_idx ON public.items (created_by, created_at DESC, id);
CREATE INDEX items_owner_active_idx ON public.items (created_by, is_active, deleted_at);
CREATE UNIQUE INDEX items_owner_name_unique ON public.items (created_by, lower(name)) WHERE deleted_at IS NULL;

CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  city_id uuid NOT NULL,
  state_id uuid NOT NULL REFERENCES public.states(id),
  gstin text,
  credit_days integer NOT NULL DEFAULT 0 CHECK (credit_days >= 0),
  default_salesman uuid,
  notes text NOT NULL DEFAULT '',
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid,
  CHECK (length(trim(name)) > 0),
  CHECK (gstin IS NULL OR length(trim(gstin)) BETWEEN 1 AND 15),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL)),
  FOREIGN KEY (city_id, state_id, created_by) REFERENCES public.cities (id, state_id, created_by),
  FOREIGN KEY (default_salesman, created_by) REFERENCES public.salesmen (id, created_by)
);
GRANT SELECT, INSERT, UPDATE ON public.customers TO authenticated;
GRANT ALL ON public.customers TO service_role;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY customers_owner_read ON public.customers FOR SELECT TO authenticated USING (created_by = (select auth.uid()));
CREATE POLICY customers_owner_insert ON public.customers FOR INSERT TO authenticated WITH CHECK (created_by = (select auth.uid()));
CREATE POLICY customers_owner_update ON public.customers FOR UPDATE TO authenticated USING (created_by = (select auth.uid())) WITH CHECK (created_by = (select auth.uid()));
CREATE INDEX customers_owner_created_idx ON public.customers (created_by, created_at DESC, id);
CREATE INDEX customers_city_state_idx ON public.customers (city_id, state_id);
CREATE INDEX customers_state_id_idx ON public.customers (state_id);
CREATE INDEX customers_default_salesman_idx ON public.customers (default_salesman);
CREATE UNIQUE INDEX customers_owner_name_phone_unique ON public.customers (created_by, lower(name), phone) WHERE deleted_at IS NULL;

CREATE TABLE public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  city_id uuid NOT NULL,
  state_id uuid NOT NULL REFERENCES public.states(id),
  gstin text,
  notes text NOT NULL DEFAULT '',
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid,
  CHECK (length(trim(name)) > 0),
  CHECK (gstin IS NULL OR length(trim(gstin)) BETWEEN 1 AND 15),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL)),
  FOREIGN KEY (city_id, state_id, created_by) REFERENCES public.cities (id, state_id, created_by)
);
GRANT SELECT, INSERT, UPDATE ON public.suppliers TO authenticated;
GRANT ALL ON public.suppliers TO service_role;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY suppliers_owner_read ON public.suppliers FOR SELECT TO authenticated USING (created_by = (select auth.uid()));
CREATE POLICY suppliers_owner_insert ON public.suppliers FOR INSERT TO authenticated WITH CHECK (created_by = (select auth.uid()));
CREATE POLICY suppliers_owner_update ON public.suppliers FOR UPDATE TO authenticated USING (created_by = (select auth.uid())) WITH CHECK (created_by = (select auth.uid()));
CREATE INDEX suppliers_owner_created_idx ON public.suppliers (created_by, created_at DESC, id);
CREATE INDEX suppliers_city_state_idx ON public.suppliers (city_id, state_id);
CREATE INDEX suppliers_state_id_idx ON public.suppliers (state_id);
CREATE UNIQUE INDEX suppliers_owner_name_phone_unique ON public.suppliers (created_by, lower(name), phone) WHERE deleted_at IS NULL;

CREATE TABLE public.saved_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('items', 'customers', 'suppliers', 'salesmen', 'cities', 'states')),
  name text NOT NULL,
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort_by text NOT NULL DEFAULT 'created_at',
  sort_direction text NOT NULL DEFAULT 'desc' CHECK (sort_direction IN ('asc', 'desc')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid,
  CHECK (length(trim(name)) > 0),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);
GRANT SELECT, INSERT, UPDATE ON public.saved_views TO authenticated;
GRANT ALL ON public.saved_views TO service_role;
ALTER TABLE public.saved_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY saved_views_owner_read ON public.saved_views FOR SELECT TO authenticated USING (created_by = (select auth.uid()));
CREATE POLICY saved_views_owner_insert ON public.saved_views FOR INSERT TO authenticated WITH CHECK (created_by = (select auth.uid()));
CREATE POLICY saved_views_owner_update ON public.saved_views FOR UPDATE TO authenticated USING (created_by = (select auth.uid())) WITH CHECK (created_by = (select auth.uid()));
CREATE INDEX saved_views_owner_created_idx ON public.saved_views (created_by, created_at DESC, id);
CREATE UNIQUE INDEX saved_views_owner_entity_name_unique ON public.saved_views (created_by, entity_type, lower(name)) WHERE deleted_at IS NULL;

CREATE TABLE public.activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  record_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('create', 'update')),
  actor_id uuid NOT NULL,
  record_owner_id uuid NOT NULL,
  old_values jsonb,
  new_values jsonb,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid,
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);
GRANT SELECT ON public.activity_log TO authenticated;
GRANT ALL ON public.activity_log TO service_role;
ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY activity_log_owner_read ON public.activity_log FOR SELECT TO authenticated USING (record_owner_id = (select auth.uid()));
CREATE INDEX activity_log_owner_created_idx ON public.activity_log (record_owner_id, created_at DESC, id);
CREATE INDEX activity_log_entity_record_idx ON public.activity_log (entity_type, record_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.stockbook_update_record_metadata()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.created_by := OLD.created_by;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := now();
  IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
    IF NEW.deleted_at IS NULL THEN
      NEW.deleted_by := NULL;
    ELSE
      NEW.deleted_by := (select auth.uid());
    END IF;
  ELSE
    NEW.deleted_by := OLD.deleted_by;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.stockbook_audit_record_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_record jsonb;
  v_owner uuid;
  v_actor uuid := (select auth.uid());
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_new := to_jsonb(NEW);
    v_record := v_new;
  ELSE
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    v_record := v_new;
  END IF;
  v_owner := nullif(v_record->>'created_by', '')::uuid;
  IF v_owner IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  INSERT INTO public.activity_log (entity_type, record_id, action, actor_id, record_owner_id, old_values, new_values, created_by)
  VALUES (TG_TABLE_NAME, (v_record->>'id')::uuid, CASE WHEN TG_OP = 'INSERT' THEN 'create' ELSE 'update' END, COALESCE(v_actor, v_owner), v_owner, v_old, v_new, COALESCE(v_actor, v_owner));
  RETURN COALESCE(NEW, OLD);
END;
$$;
REVOKE ALL ON FUNCTION public.stockbook_audit_record_change() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.stockbook_validate_location_owner()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_state_owner uuid;
BEGIN
  SELECT created_by INTO v_state_owner FROM public.states WHERE id = NEW.state_id AND deleted_at IS NULL;
  IF NOT FOUND OR (v_state_owner IS NOT NULL AND v_state_owner <> NEW.created_by) THEN
    RAISE EXCEPTION 'Choose an available state from your managed location list';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER states_metadata_before_update BEFORE UPDATE ON public.states FOR EACH ROW EXECUTE FUNCTION public.stockbook_update_record_metadata();
CREATE TRIGGER salesmen_metadata_before_update BEFORE UPDATE ON public.salesmen FOR EACH ROW EXECUTE FUNCTION public.stockbook_update_record_metadata();
CREATE TRIGGER cities_metadata_before_update BEFORE UPDATE ON public.cities FOR EACH ROW EXECUTE FUNCTION public.stockbook_update_record_metadata();
CREATE TRIGGER items_metadata_before_update BEFORE UPDATE ON public.items FOR EACH ROW EXECUTE FUNCTION public.stockbook_update_record_metadata();
CREATE TRIGGER customers_metadata_before_update BEFORE UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.stockbook_update_record_metadata();
CREATE TRIGGER suppliers_metadata_before_update BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.stockbook_update_record_metadata();
CREATE TRIGGER saved_views_metadata_before_update BEFORE UPDATE ON public.saved_views FOR EACH ROW EXECUTE FUNCTION public.stockbook_update_record_metadata();
CREATE TRIGGER cities_validate_state_owner BEFORE INSERT OR UPDATE OF state_id, created_by ON public.cities FOR EACH ROW EXECUTE FUNCTION public.stockbook_validate_location_owner();

CREATE TRIGGER states_audit_changes AFTER INSERT OR UPDATE ON public.states FOR EACH ROW EXECUTE FUNCTION public.stockbook_audit_record_change();
CREATE TRIGGER salesmen_audit_changes AFTER INSERT OR UPDATE ON public.salesmen FOR EACH ROW EXECUTE FUNCTION public.stockbook_audit_record_change();
CREATE TRIGGER cities_audit_changes AFTER INSERT OR UPDATE ON public.cities FOR EACH ROW EXECUTE FUNCTION public.stockbook_audit_record_change();
CREATE TRIGGER items_audit_changes AFTER INSERT OR UPDATE ON public.items FOR EACH ROW EXECUTE FUNCTION public.stockbook_audit_record_change();
CREATE TRIGGER customers_audit_changes AFTER INSERT OR UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.stockbook_audit_record_change();
CREATE TRIGGER suppliers_audit_changes AFTER INSERT OR UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.stockbook_audit_record_change();
CREATE TRIGGER saved_views_audit_changes AFTER INSERT OR UPDATE ON public.saved_views FOR EACH ROW EXECUTE FUNCTION public.stockbook_audit_record_change();

INSERT INTO public.states (name, is_system, created_by) VALUES
('Andhra Pradesh', true, null), ('Arunachal Pradesh', true, null), ('Assam', true, null), ('Bihar', true, null), ('Chhattisgarh', true, null), ('Goa', true, null), ('Gujarat', true, null), ('Haryana', true, null), ('Himachal Pradesh', true, null), ('Jharkhand', true, null), ('Karnataka', true, null), ('Kerala', true, null), ('Madhya Pradesh', true, null), ('Maharashtra', true, null), ('Manipur', true, null), ('Meghalaya', true, null), ('Mizoram', true, null), ('Nagaland', true, null), ('Odisha', true, null), ('Punjab', true, null), ('Rajasthan', true, null), ('Sikkim', true, null), ('Tamil Nadu', true, null), ('Telangana', true, null), ('Tripura', true, null), ('Uttar Pradesh', true, null), ('Uttarakhand', true, null), ('West Bengal', true, null), ('Andaman and Nicobar Islands', true, null), ('Chandigarh', true, null), ('Dadra and Nagar Haveli and Daman and Diu', true, null), ('Delhi', true, null), ('Jammu and Kashmir', true, null), ('Ladakh', true, null), ('Lakshadweep', true, null), ('Puducherry', true, null);