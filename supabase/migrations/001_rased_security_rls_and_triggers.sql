-- =============================================================================
-- Rasd El Oued (رصد الوادي) - Non-Destructive Security, RLS, Storage & Audit SQL
-- =============================================================================
-- IMPORTANT:
-- 1) Preserves existing tables (profiles, field_records, audit_logs,
--    moderation_rejections) and private storage bucket (rased-attachments).
-- 2) Uses additive IF NOT EXISTS checks only — never drops tables or columns.
-- 3) Enforces RBAC (admin / field_officer), anti-privilege escalation,
--    immutable database-driven audit logs, and private bucket path isolation.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Ensure additive column compatibility without touching existing columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'field_officer',
  ADD COLUMN IF NOT EXISTS municipality text DEFAULT 'الوادي',
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.field_records
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS municipality text,
  ADD COLUMN IF NOT EXISTS neighborhood text,
  ADD COLUMN IF NOT EXISTS street text,
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lng double precision,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS assigned_team text DEFAULT 'وحدة التدخل الميداني',
  ADD COLUMN IF NOT EXISTS reported_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS notes text DEFAULT '',
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'wilaya',
  ADD COLUMN IF NOT EXISTS owner_id uuid,
  ADD COLUMN IF NOT EXISTS before_image text,
  ADD COLUMN IF NOT EXISTS after_image text,
  ADD COLUMN IF NOT EXISTS has_before_image boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS has_after_image boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cleanliness_type text,
  ADD COLUMN IF NOT EXISTS lighting_fault_type text,
  ADD COLUMN IF NOT EXISTS lighting_axis text,
  ADD COLUMN IF NOT EXISTS affected_poles_count integer,
  ADD COLUMN IF NOT EXISTS tree_species text,
  ADD COLUMN IF NOT EXISTS planted_count integer,
  ADD COLUMN IF NOT EXISTS surviving_count integer,
  ADD COLUMN IF NOT EXISTS last_irrigation_date text,
  ADD COLUMN IF NOT EXISTS needs_maintenance boolean,
  ADD COLUMN IF NOT EXISTS maintenance_reason text;

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS actor_uid uuid,
  ADD COLUMN IF NOT EXISTS actor_name text,
  ADD COLUMN IF NOT EXISTS action text,
  ADD COLUMN IF NOT EXISTS record_id text,
  ADD COLUMN IF NOT EXISTS record_code text,
  ADD COLUMN IF NOT EXISTS summary text,
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'wilaya',
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.moderation_rejections
  ADD COLUMN IF NOT EXISTS reason_code text,
  ADD COLUMN IF NOT EXISTS reason_label text,
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS municipality text,
  ADD COLUMN IF NOT EXISTS neighborhood text,
  ADD COLUMN IF NOT EXISTS source text DEFAULT 'citizen',
  ADD COLUMN IF NOT EXISTS had_image boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'wilaya',
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Helpful indexes for filtering, tracking by code, and sorting
CREATE INDEX IF NOT EXISTS idx_field_records_code ON public.field_records (code);
CREATE INDEX IF NOT EXISTS idx_field_records_reported_at ON public.field_records (reported_at DESC);
CREATE INDEX IF NOT EXISTS idx_field_records_mun_status ON public.field_records (municipality, status, category);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_moderation_rejections_created_at ON public.moderation_rejections (created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. RBAC Helper Functions (SECURITY DEFINER with fixed search_path)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN NULL
    ELSE (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() = 'admin', false);
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('admin', 'field_officer'), false);
$$;

-- ---------------------------------------------------------------------------
-- 3. Profiles RLS + Anti-Privilege-Escalation Guard
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.guard_profile_role_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Allow server/service_role or existing admins to set any role
  IF auth.uid() IS NULL OR public.is_admin() THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Self-registration can never grant admin
    NEW.role := 'field_officer';
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Forbidden: only admins can modify user roles';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_role_change ON public.profiles;
CREATE TRIGGER trg_guard_profile_role_change
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_role_change();

DROP POLICY IF EXISTS profiles_select_own_or_admin ON public.profiles;
CREATE POLICY profiles_select_own_or_admin
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS profiles_update_own_or_admin ON public.profiles;
CREATE POLICY profiles_update_own_or_admin
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS profiles_admin_insert ON public.profiles;
CREATE POLICY profiles_admin_insert
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS profiles_admin_delete ON public.profiles;
CREATE POLICY profiles_admin_delete
  ON public.profiles
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- ---------------------------------------------------------------------------
-- 4. Field Records RLS + Role Restrictions + Server-Enforced Audit Triggers
-- ---------------------------------------------------------------------------
ALTER TABLE public.field_records ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.guard_field_record_mutations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Always refresh updated_at on updates
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := now();

    -- Service role / SQL editor bypass
    IF auth.uid() IS NULL OR public.is_admin() THEN
      RETURN NEW;
    END IF;

    -- Field officers cannot mutate assigned_team or edit completed records
    IF NOT public.is_staff() THEN
      RAISE EXCEPTION 'Forbidden: staff access required to modify records';
    END IF;

    IF OLD.status = 'completed' THEN
      RAISE EXCEPTION 'Forbidden: only admins can reopen or edit completed records';
    END IF;

    IF NEW.assigned_team IS DISTINCT FROM OLD.assigned_team THEN
      RAISE EXCEPTION 'Forbidden: only admins can reassign intervention teams';
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_field_record_mutations ON public.field_records;
CREATE TRIGGER trg_guard_field_record_mutations
  BEFORE UPDATE ON public.field_records
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_field_record_mutations();

DROP POLICY IF EXISTS field_records_public_read ON public.field_records;
CREATE POLICY field_records_public_read
  ON public.field_records
  FOR SELECT
  TO anon, authenticated
  USING (visibility = 'wilaya' OR public.is_staff());

-- Citizens (including anonymous auth sessions) can submit initial reports only
DROP POLICY IF EXISTS field_records_citizen_insert ON public.field_records;
CREATE POLICY field_records_citizen_insert
  ON public.field_records
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    public.is_staff()
    OR (
      status IN ('new', 'pending_review')
      AND after_image IS NULL
      AND has_after_image = false
      AND visibility = 'wilaya'
      AND (owner_id IS NULL OR owner_id = auth.uid())
      AND category IN ('cleanliness', 'lighting', 'afforestation')
      AND priority IN ('urgent', 'medium', 'normal')
      AND char_length(trim(coalesce(title, ''))) BETWEEN 3 AND 180
    )
  );

DROP POLICY IF EXISTS field_records_staff_update ON public.field_records;
CREATE POLICY field_records_staff_update
  ON public.field_records
  FOR UPDATE
  TO authenticated
  USING (public.is_admin() OR (public.is_staff() AND status <> 'completed'))
  WITH CHECK (
    (public.is_admin() OR public.is_staff())
    AND status IN ('pending_review', 'new', 'in_progress', 'completed')
    AND category IN ('cleanliness', 'lighting', 'afforestation')
    AND priority IN ('urgent', 'medium', 'normal')
  );

DROP POLICY IF EXISTS field_records_admin_delete ON public.field_records;
CREATE POLICY field_records_admin_delete
  ON public.field_records
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- Immutable Automatic Audit Log Trigger
CREATE OR REPLACE FUNCTION public.write_field_record_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_uid uuid;
  v_actor_name text;
  v_action text;
  v_summary text;
  v_rec_id text;
  v_rec_code text;
BEGIN
  v_actor_uid := auth.uid();

  IF v_actor_uid IS NOT NULL THEN
    SELECT coalesce(nullif(trim(p.display_name), ''), p.email, 'مستخدم المنظومة')
    INTO v_actor_name
    FROM public.profiles p
    WHERE p.id = v_actor_uid
    LIMIT 1;
  END IF;

  IF v_actor_name IS NULL THEN
    v_actor_name := CASE WHEN v_actor_uid IS NULL THEN 'النظام / خادم التطبيق' ELSE 'مواطن / عون ميداني' END;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_action := 'create';
    v_rec_id := NEW.id::text;
    v_rec_code := coalesce(NEW.code, 'RSD');
    v_summary := format('إضافة بلاغ (%s) في بلدية %s: %s', coalesce(NEW.category, ''), coalesce(NEW.municipality, ''), left(coalesce(NEW.title, ''), 120));
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'status_update';
    v_rec_id := NEW.id::text;
    v_rec_code := coalesce(NEW.code, 'RSD');
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      v_summary := format('تغيير حالة السجل من "%s" إلى "%s"', OLD.status, NEW.status);
    ELSIF NEW.assigned_team IS DISTINCT FROM OLD.assigned_team THEN
      v_summary := format('تحديث فرقة التدخل إلى "%s"', coalesce(NEW.assigned_team, ''));
    ELSIF NEW.before_image IS DISTINCT FROM OLD.before_image OR NEW.after_image IS DISTINCT FROM OLD.after_image THEN
      v_summary := 'تحديث الصور الميدانية المرفقة (قبل / بعد التدخل)';
    ELSE
      v_summary := 'تحديث تفاصيل السجل الميداني';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'delete';
    v_rec_id := OLD.id::text;
    v_rec_code := coalesce(OLD.code, 'RSD');
    v_summary := format('حذف السجل الميداني (%s): %s', coalesce(OLD.municipality, ''), left(coalesce(OLD.title, ''), 120));
  END IF;

  INSERT INTO public.audit_logs (
    actor_uid,
    actor_name,
    action,
    record_id,
    record_code,
    summary,
    visibility
  ) VALUES (
    v_actor_uid,
    v_actor_name,
    v_action,
    v_rec_id,
    v_rec_code,
    left(v_summary, 280),
    'wilaya'
  );

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_field_records_audit ON public.field_records;
CREATE TRIGGER trg_field_records_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.field_records
  FOR EACH ROW
  EXECUTE FUNCTION public.write_field_record_audit_log();

-- ---------------------------------------------------------------------------
-- 5. Audit Logs RLS (Read by Admin only; writes strictly via DB trigger)
-- ---------------------------------------------------------------------------
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS audit_logs_admin_read ON public.audit_logs;
CREATE POLICY audit_logs_admin_read
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- No client INSERT/UPDATE/DELETE policies on audit_logs -> immutable ledger

-- ---------------------------------------------------------------------------
-- 6. Moderation Rejections RLS (Sanitized logging; admin-only inspection)
-- ---------------------------------------------------------------------------
ALTER TABLE public.moderation_rejections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS moderation_rejections_admin_read ON public.moderation_rejections;
CREATE POLICY moderation_rejections_admin_read
  ON public.moderation_rejections
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS moderation_rejections_insert_sanitized ON public.moderation_rejections;
CREATE POLICY moderation_rejections_insert_sanitized
  ON public.moderation_rejections
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    visibility = 'wilaya'
    AND category IN ('cleanliness', 'lighting', 'afforestation')
    AND source IN ('citizen', 'admin')
    AND char_length(trim(coalesce(reason_code, ''))) BETWEEN 2 AND 80
    AND char_length(trim(coalesce(reason_label, ''))) BETWEEN 2 AND 180
  );

-- ---------------------------------------------------------------------------
-- 7. Private Storage Bucket `rased-attachments` (`USER_ID/REPORT_ID/filename`)
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'rased-attachments',
  'rased-attachments',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS rased_attachments_upload_own_folder ON storage.objects;
CREATE POLICY rased_attachments_upload_own_folder
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'rased-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS rased_attachments_read_staff_or_owner ON storage.objects;
CREATE POLICY rased_attachments_read_staff_or_owner
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'rased-attachments'
    AND (
      public.is_staff()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS rased_attachments_admin_delete ON storage.objects;
CREATE POLICY rased_attachments_admin_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'rased-attachments'
    AND public.is_admin()
  );

-- ---------------------------------------------------------------------------
-- 8. Enable Supabase Realtime on Core Tables safely
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.field_records;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.audit_logs;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.moderation_rejections;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
