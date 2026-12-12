BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('application-resumes', 'application-resumes', false, 5242880, ARRAY['application/pdf']);

CREATE POLICY application_resume_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'application-resumes'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY application_resume_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'application-resumes'
    AND owner_id = (SELECT auth.uid())::text
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY application_resume_cleanup ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'application-resumes'
    AND owner_id = (SELECT auth.uid())::text
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND NOT EXISTS (
      SELECT 1 FROM public.applications AS application
      WHERE application.user_id = (SELECT auth.uid())
        AND storage.objects.name = application.user_id::text || '/' || application.resume_version_id::text || '.pdf'
    )
  );

-- Save the two rows together using the caller's existing table permissions and RLS policies.
CREATE FUNCTION public.create_application_with_resume_attachment(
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
    id, user_id, company, role, job_url, reference_number, status, applied_date,
    salary_min, salary_max, location, work_type, source, resume_version_id, notes
  )
  VALUES (
    p_id, caller, fields.company, fields.role, fields.job_url, fields.reference_number,
    fields.status, fields.applied_date, fields.salary_min, fields.salary_max, fields.location,
    fields.work_type, fields.source, p_id, fields.notes
  )
  RETURNING * INTO saved;

  RETURN pg_catalog.to_jsonb(saved);
END;
$$;

REVOKE ALL ON FUNCTION public.create_application_with_resume_attachment(uuid, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_application_with_resume_attachment(uuid, jsonb, jsonb) TO authenticated;

COMMIT;
