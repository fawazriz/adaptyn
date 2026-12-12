BEGIN;

ALTER TABLE public.applications
ADD COLUMN IF NOT EXISTS job_description TEXT;

-- Include the description in the existing atomic application and resume insert.
CREATE OR REPLACE FUNCTION public.create_application_with_resume_attachment(
  p_id uuid,
  p_application jsonb,
  p_attachment jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  caller uuid := auth.uid();
  object_key text := caller::text || '/' || p_id::text || '.pdf';
  fields public.applications;
  saved public.applications;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id = 'application-resumes' AND name = object_key AND owner_id = caller::text
  ) THEN
    RAISE EXCEPTION 'Resume object not found' USING ERRCODE = '23514';
  END IF;

  fields := pg_catalog.jsonb_populate_record(
    NULL::public.applications, p_application - ARRAY['id', 'user_id', 'resume_version_id', 'created_at']
  );

  INSERT INTO public.resumes (id, user_id, name, content, status)
  VALUES (p_id, caller, p_attachment->>'filename', p_attachment || pg_catalog.jsonb_build_object(
    'kind', 'application-pdf-attachment', 'storage_key', object_key
  ), 'active');

  INSERT INTO public.applications (
    id, user_id, company, role, job_url, job_description, reference_number, status, applied_date,
    salary_min, salary_max, location, work_type, source, resume_version_id, notes
  )
  VALUES (
    p_id, caller, fields.company, fields.role, fields.job_url, fields.job_description, fields.reference_number,
    fields.status, fields.applied_date, fields.salary_min, fields.salary_max, fields.location,
    fields.work_type, fields.source, p_id, fields.notes
  )
  RETURNING * INTO saved;

  RETURN pg_catalog.to_jsonb(saved);
END;
$$;

COMMIT;
