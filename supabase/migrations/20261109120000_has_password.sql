-- A tela de conta precisa saber se a pessoa já tem senha (contas vindas da demo ou do
-- Google/GitHub não têm): com senha, trocar exige a atual; sem senha, ela cria uma.
create or replace function public.has_password()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select u.encrypted_password is not null and u.encrypted_password <> ''
                     from auth.users u where u.id = auth.uid()), false)
$$;

revoke all on function public.has_password() from public, anon;
grant execute on function public.has_password() to authenticated;
