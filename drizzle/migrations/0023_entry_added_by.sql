-- Names of the owner and staff, so every entry can show who added it.
-- Staff cannot read user_roles or profiles, so this returns only the name and role of people in
-- the same business: no email, no permissions. Switched-off staff are kept, for their old entries.
-- Only one function is added. No saved entry, table or rule is changed.

CREATE FUNCTION public.stockbook_team_names() RETURNS TABLE(user_id uuid,name text,role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 -- The owner's name is the one on their Profile page, unless it is still the automatic one (the
 -- first part of their email). Staff names are given when their login is made.
 SELECT r.user_id,
  coalesce(CASE WHEN r.role='owner' THEN nullif(nullif(btrim(p.display_name),''),split_part(r.email,'@',1)) END,nullif(btrim(r.display_name),''),''),
  r.role::text
 FROM public.user_roles r LEFT JOIN public.profiles p ON p.user_id=r.user_id
 WHERE r.owner_id=(select public.stockbook_owner_id())
$$;
REVOKE ALL ON FUNCTION public.stockbook_team_names() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.stockbook_team_names() TO authenticated;
