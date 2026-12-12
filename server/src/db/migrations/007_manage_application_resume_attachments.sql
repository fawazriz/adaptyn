BEGIN;

-- Serialize new links with cleanup claims, including links written outside the application API.
CREATE FUNCTION public.guard_application_resume_link()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  linked public.resumes;
BEGIN
  IF NEW.resume_version_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.resume_version_id IS NOT DISTINCT FROM OLD.resume_version_id
      AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id THEN RETURN NEW; END IF;
  END IF;

  SELECT * INTO linked FROM public.resumes WHERE id = NEW.resume_version_id FOR SHARE;
  IF NOT FOUND OR linked.user_id IS DISTINCT FROM NEW.user_id
    OR linked.content @> '{"kind":"application-pdf-attachment","cleanup_pending":true}'::jsonb THEN
    RAISE EXCEPTION 'Resume is unavailable' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_application_resume_link() FROM PUBLIC;

CREATE TRIGGER guard_application_resume_link
BEFORE INSERT OR UPDATE OF resume_version_id, user_id ON public.applications
FOR EACH ROW EXECUTE FUNCTION public.guard_application_resume_link();

-- Cleanup claims are the only updates allowed on uploaded resume metadata.
CREATE POLICY protect_application_resume_metadata ON public.resumes AS RESTRICTIVE
FOR UPDATE TO authenticated
USING (NOT (content @> '{"kind":"application-pdf-attachment"}'::jsonb))
WITH CHECK (NOT (content @> '{"kind":"application-pdf-attachment"}'::jsonb));

CREATE POLICY require_application_resume_cleanup_claim ON public.resumes AS RESTRICTIVE
FOR DELETE TO authenticated
USING (
  NOT (content @> '{"kind":"application-pdf-attachment"}'::jsonb)
  OR content @> '{"cleanup_pending":true}'::jsonb
);

CREATE FUNCTION public.change_application_resume_attachment(
  p_application_id uuid,
  p_expected_resume_id uuid,
  p_resume_id uuid,
  p_attachment jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  caller uuid := auth.uid();
  object_key text := caller::text || '/' || p_resume_id::text || '.pdf';
  current_application public.applications;
  saved public.applications;
BEGIN
  SELECT * INTO current_application FROM public.applications
  WHERE id = p_application_id AND user_id = caller
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Application not found' USING ERRCODE = 'PT404';
  END IF;
  IF current_application.resume_version_id IS DISTINCT FROM p_expected_resume_id THEN
    RAISE EXCEPTION 'Resume attachment changed' USING ERRCODE = 'PT409';
  END IF;

  IF p_resume_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM storage.objects
      WHERE bucket_id = 'application-resumes' AND name = object_key AND owner_id = caller::text
    ) THEN
      RAISE EXCEPTION 'Resume object not found' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.resumes (id, user_id, name, content, status)
    VALUES (p_resume_id, caller, p_attachment->>'filename', p_attachment || pg_catalog.jsonb_build_object(
      'kind', 'application-pdf-attachment', 'storage_key', object_key, 'cleanup_pending', false
    ), 'active');
  ELSIF p_expected_resume_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.resumes WHERE id = p_expected_resume_id AND user_id = caller
      AND content @> '{"kind":"application-pdf-attachment"}'::jsonb
  ) THEN
    RAISE EXCEPTION 'Resume attachment not found' USING ERRCODE = 'PT404';
  END IF;

  UPDATE public.applications SET resume_version_id = p_resume_id
  WHERE id = p_application_id AND user_id = caller
  RETURNING * INTO saved;

  RETURN pg_catalog.to_jsonb(saved);
END;
$$;

-- Inspect all application references while holding the resume lock, then block future links.
CREATE FUNCTION public.claim_unused_application_resume(p_resume_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  caller uuid := auth.uid();
BEGIN
  PERFORM 1 FROM public.resumes
  WHERE id = p_resume_id AND user_id = caller
    AND content @> '{"kind":"application-pdf-attachment"}'::jsonb
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.applications WHERE resume_version_id = p_resume_id) THEN
    RETURN false;
  END IF;

  UPDATE public.resumes SET content = content || '{"cleanup_pending":true}'::jsonb
  WHERE id = p_resume_id AND user_id = caller;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.change_application_resume_attachment(uuid, uuid, uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_unused_application_resume(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_application_resume_attachment(uuid, uuid, uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_unused_application_resume(uuid) TO authenticated;

COMMIT;
