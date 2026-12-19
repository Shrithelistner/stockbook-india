CREATE INDEX customers_city_state_owner_idx ON public.customers (city_id, state_id, created_by);
CREATE INDEX customers_salesman_owner_idx ON public.customers (default_salesman, created_by);
CREATE INDEX suppliers_city_state_owner_idx ON public.suppliers (city_id, state_id, created_by);