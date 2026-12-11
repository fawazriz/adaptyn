-- Apply the permission changes together in one transaction.
BEGIN;

-- Turn on row-level security for all three tables.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resumes ENABLE ROW LEVEL SECURITY;

-- Clear existing permissions before granting the access needed.
REVOKE ALL ON TABLE public.profiles, public.applications, public.resumes
  FROM PUBLIC, anon, authenticated;

-- The signup trigger creates profiles. Signed-in users can manage their own.
GRANT SELECT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.applications, public.resumes TO authenticated;

-- Match the signed-in user to the profile ID.
CREATE POLICY profiles_owner_access ON public.profiles
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- Match the signed-in user to the application owner.
CREATE POLICY applications_owner_access ON public.applications
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- Match the signed-in user to the resume owner.
CREATE POLICY resumes_owner_access ON public.resumes
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

COMMIT;
