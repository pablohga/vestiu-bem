-- Fecha o acesso público a public.generated_images (RLS estava desligada em produção).
-- Cada pessoa acessa apenas as próprias provas.

DROP POLICY IF EXISTS "generated_images_select_own" ON public.generated_images;
DROP POLICY IF EXISTS "generated_images_insert_own" ON public.generated_images;
DROP POLICY IF EXISTS "generated_images_delete_own" ON public.generated_images;

CREATE POLICY "generated_images_select_own" ON public.generated_images
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "generated_images_insert_own" ON public.generated_images
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "generated_images_delete_own" ON public.generated_images
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Sem policy de UPDATE: o app nunca altera uma prova já gerada.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.generated_images FROM anon;
REVOKE UPDATE, TRUNCATE ON public.generated_images FROM authenticated;

ALTER TABLE public.generated_images ENABLE ROW LEVEL SECURITY;
