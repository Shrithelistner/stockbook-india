ALTER TABLE public.states ALTER COLUMN created_by SET DEFAULT auth.uid();
CREATE UNIQUE INDEX states_name_case_insensitive_unique ON public.states (lower(name));