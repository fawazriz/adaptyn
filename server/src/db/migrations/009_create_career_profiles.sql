BEGIN;

CREATE TABLE public.career_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  professional_headline varchar(200),
  contact_email varchar(254),
  phone_number varchar(60),
  location varchar(200),
  linkedin_url varchar(2048),
  github_url varchar(2048),
  portfolio_url varchar(2048),
  professional_summary varchar(12000),
  reference_resume_id uuid REFERENCES public.resumes(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.profile_education (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  institution varchar(200) NOT NULL CHECK (btrim(institution) <> ''),
  degree varchar(200),
  field_of_study varchar(200),
  start_date date,
  graduation_date date,
  currently_enrolled boolean NOT NULL DEFAULT false,
  gpa varchar(40),
  relevant_coursework varchar(12000),
  additional_details varchar(12000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (graduation_date >= start_date),
  CHECK (NOT currently_enrolled OR graduation_date IS NULL)
);

CREATE TABLE public.profile_experiences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  company varchar(200) NOT NULL CHECK (btrim(company) <> ''),
  job_title varchar(200) NOT NULL CHECK (btrim(job_title) <> ''),
  employment_type varchar(200),
  location varchar(200),
  start_date date,
  end_date date,
  currently_working boolean NOT NULL DEFAULT false,
  description varchar(12000),
  responsibilities varchar(12000),
  achievements varchar(12000),
  technologies_used varchar(12000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  CHECK (NOT currently_working OR end_date IS NULL)
);

CREATE TABLE public.profile_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name varchar(200) NOT NULL CHECK (btrim(name) <> ''),
  description varchar(12000),
  role varchar(200),
  start_date date,
  end_date date,
  currently_working boolean NOT NULL DEFAULT false,
  technologies_used varchar(12000),
  contributions varchar(12000),
  achievements varchar(12000),
  repository_url varchar(2048),
  live_url varchar(2048),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  CHECK (NOT currently_working OR end_date IS NULL)
);

CREATE TABLE public.profile_skills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name varchar(200) NOT NULL CHECK (btrim(name) <> ''),
  category varchar(200) NOT NULL CHECK (btrim(category) <> ''),
  proficiency varchar(200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.profile_certifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name varchar(200) NOT NULL CHECK (btrim(name) <> ''),
  issuing_organization varchar(200),
  type varchar(20) NOT NULL CHECK (type IN ('certification', 'award')),
  issue_date date,
  expiration_date date,
  credential_url varchar(2048),
  description varchar(12000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expiration_date >= issue_date)
);

CREATE INDEX career_profiles_reference_resume_idx ON public.career_profiles (reference_resume_id)
WHERE reference_resume_id IS NOT NULL;

CREATE FUNCTION public.touch_career_profile_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'career_profiles', 'profile_education', 'profile_experiences',
    'profile_projects', 'profile_skills', 'profile_certifications'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', table_name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated', table_name);
    EXECUTE format('CREATE POLICY owner_access ON public.%I FOR ALL TO authenticated
      USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id)', table_name);
    EXECUTE format('CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.%I
      FOR EACH ROW EXECUTE FUNCTION public.touch_career_profile_updated_at()', table_name);
    IF table_name <> 'career_profiles' THEN
      EXECUTE format('CREATE INDEX ON public.%I (user_id, created_at, id)', table_name);
    END IF;
  END LOOP;
END;
$$;

-- Check editable resume ownership even when the reference is written outside Express.
CREATE FUNCTION public.guard_career_reference_resume()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.reference_resume_id IS NOT NULL THEN
    PERFORM 1 FROM public.resumes
    WHERE id = NEW.reference_resume_id AND user_id = NEW.user_id
      AND NOT (content @> '{"kind":"application-pdf-attachment"}'::jsonb)
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Resume not found' USING ERRCODE = 'PT404';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_career_reference_resume() FROM PUBLIC;

CREATE TRIGGER guard_reference_resume
BEFORE INSERT OR UPDATE OF reference_resume_id, user_id ON public.career_profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_career_reference_resume();

-- Save the existing display name and supplementary career details together.
CREATE FUNCTION public.save_career_personal(p_full_name text, p_fields jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  caller uuid := auth.uid();
  account public.profiles;
  saved public.career_profiles;
BEGIN
  UPDATE public.profiles SET full_name = p_full_name WHERE id = caller
  RETURNING * INTO account;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found' USING ERRCODE = 'PT404';
  END IF;

  INSERT INTO public.career_profiles (
    user_id, professional_headline, contact_email, phone_number, location, linkedin_url,
    github_url, portfolio_url, professional_summary
  ) VALUES (
    caller, p_fields->>'professional_headline',
    CASE WHEN lower(p_fields->>'contact_email') <> lower(account.email) THEN p_fields->>'contact_email' END,
    p_fields->>'phone_number', p_fields->>'location', p_fields->>'linkedin_url',
    p_fields->>'github_url', p_fields->>'portfolio_url', p_fields->>'professional_summary'
  )
  ON CONFLICT (user_id) DO UPDATE SET
    professional_headline = EXCLUDED.professional_headline,
    contact_email = EXCLUDED.contact_email,
    phone_number = EXCLUDED.phone_number,
    location = EXCLUDED.location,
    linkedin_url = EXCLUDED.linkedin_url,
    github_url = EXCLUDED.github_url,
    portfolio_url = EXCLUDED.portfolio_url,
    professional_summary = EXCLUDED.professional_summary
  RETURNING * INTO saved;

  RETURN to_jsonb(saved) - ARRAY['user_id', 'reference_resume_id', 'created_at', 'updated_at']
    || jsonb_build_object('full_name', account.full_name, 'email', account.email);
END;
$$;

REVOKE ALL ON FUNCTION public.save_career_personal(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_career_personal(text, jsonb) TO authenticated;

COMMIT;
