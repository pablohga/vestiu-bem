-- Fecha o acesso público a public.users (RLS estava desligada em produção).

-- SECURITY DEFINER evita recursão de RLS ao consultar a própria tabela users.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'ADMIN'
  );
$$;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

DROP POLICY IF EXISTS "Allow read access to users" ON public.users;
DROP POLICY IF EXISTS "Allow authenticated user to insert own profile." ON public.users;
DROP POLICY IF EXISTS "Allow insert for authenticated users" ON public.users;
DROP POLICY IF EXISTS "Cadastro" ON public.users;
DROP POLICY IF EXISTS "users_select_own_or_admin" ON public.users;
DROP POLICY IF EXISTS "users_insert_own_as_user" ON public.users;
DROP POLICY IF EXISTS "users_delete_admin" ON public.users;

CREATE POLICY "users_select_own_or_admin" ON public.users
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin());

-- Impede que alguém crie o próprio perfil já como ADMIN.
CREATE POLICY "users_insert_own_as_user" ON public.users
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() AND lower(role) = 'user');

CREATE POLICY "users_delete_admin" ON public.users
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Sem policy de UPDATE: o app não altera perfis, e o papel (role) só muda pelo painel do Supabase.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.users FROM anon;
REVOKE UPDATE, TRUNCATE ON public.users FROM authenticated;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
