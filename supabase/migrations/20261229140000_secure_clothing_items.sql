-- Impede que visitantes e usuários comuns insiram produtos no catálogo.
-- Continuam valendo: leitura pública e as policies "Admins can insert/update/delete clothing items".
DROP POLICY IF EXISTS "Allow insert for everyone" ON public.clothing_items;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.clothing_items FROM anon;
REVOKE TRUNCATE ON public.clothing_items FROM authenticated;
