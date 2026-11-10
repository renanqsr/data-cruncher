-- Testes de segurança do banco: npm run db:test
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

-- Usuários de teste: Ana (conta), Bruno (conta) e uma sessão anônima (demo).
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_anonymous, created_at, updated_at)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ana@teste.dev', '{"locale":"pt-BR"}', false, now(), now()),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bruno@teste.dev', '{"locale":"en"}', false, now(), now()),
  ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '{}', true, now(), now());

-- 1–4: o cadastro cria workspace, membro e perfil
select is((select count(*)::int from public.workspaces where owner_id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333')), 3, 'cada usuário ganha um workspace');
select is((select count(*)::int from public.workspace_members where user_id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333')), 3, 'cada usuário vira membro do próprio workspace');
select is((select locale from public.profiles where user_id = '22222222-2222-2222-2222-222222222222'), 'en', 'idioma do cadastro vai para o perfil');
select ok((select is_demo from public.workspaces where owner_id = '33333333-3333-3333-3333-333333333333'), 'sessão anônima vira workspace de demonstração');

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;

create or replace function pg_temp.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Ana cria um dataset
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok($$ select public.create_dataset('Vendas') $$, 'Ana cria um dataset por RPC');
select is((select count(*)::int from public.datasets), 1, 'Ana enxerga o próprio dataset');

-- 7–9: gravação direta é proibida
select throws_ok($$ insert into public.datasets (workspace_id, name) select id, 'x' from public.workspaces $$, '42501', null, 'INSERT direto em datasets é negado');
select throws_ok($$ update public.datasets set name = 'hack' $$, '42501', null, 'UPDATE direto em datasets é negado');
select throws_ok($$ delete from public.reports $$, '42501', null, 'DELETE direto em reports é negado');

-- 10–11: Bruno não enxerga nada da Ana
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is((select count(*)::int from public.datasets), 0, 'Bruno não vê o dataset da Ana');
select is((select count(*)::int from public.workspaces), 1, 'Bruno só vê o próprio workspace');
select throws_ok(
  $$ select public.rename_dataset((select id from public.datasets limit 1), 'x') $$,
  'P0001', 'dataset_not_found', 'Bruno não renomeia dataset alheio (nem consegue ver o id)'
);

-- Reserva de versão: validações
select pg_temp.logout();
create temp table ids as select d.id as dataset_id from public.datasets d join public.workspaces w on w.id = d.workspace_id where w.owner_id = '11111111-1111-1111-1111-111111111111' limit 1;
grant select on ids to authenticated;
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $$ select public.reserve_version((select dataset_id from ids), 'v.csv', 'csv', 30000000, repeat('a', 64), 1000, repeat('b', 64)) $$,
  'P0001', 'file_too_large', 'CSV acima de 25 MB é recusado'
);
select throws_ok(
  $$ select public.reserve_version((select dataset_id from ids), 'v.xlsx', 'xlsx', 12000000, repeat('a', 64), 1000, repeat('b', 64)) $$,
  'P0001', 'file_too_large', '.xlsx acima de 10 MB é recusado'
);
select throws_ok(
  $$ select public.reserve_version((select dataset_id from ids), 'v.csv', 'csv', 1000, 'abc', 1000, repeat('b', 64)) $$,
  'P0001', 'invalid_hash', 'hash inválido é recusado'
);
select lives_ok(
  $$ select public.reserve_version((select dataset_id from ids), 'vendas.csv', 'csv', 1000, repeat('a', 64), 500, repeat('b', 64)) $$,
  'reserva válida funciona'
);
select is((select status from public.dataset_versions limit 1), 'uploading', 'versão reservada fica "uploading"');
select ok((select original_path like (select workspace_id::text from public.datasets limit 1) || '/%' from public.dataset_versions limit 1), 'caminho começa pelo workspace');
select throws_ok(
  $$ select public.finalize_version((select id from public.dataset_versions limit 1), 10, 2, '{}', '{"columns":[]}', '{}', '[]', 'p1', 'e1') $$,
  'P0001', 'upload_incomplete', 'não conclui sem os arquivos no Storage'
);

-- Cota por conta: 100 MB (original + normalizado, reservas ainda válidas contam)
select lives_ok(
  $$ select public.reserve_version((select dataset_id from ids), 'g1.csv', 'csv', 26214400, repeat('c', 64), 26214400, repeat('d', 64)) $$,
  'reserva grande dentro da cota funciona'
);
select throws_ok(
  $$ select public.reserve_version((select dataset_id from ids), 'g2.csv', 'csv', 26214400, repeat('e', 64), 26214400, repeat('f', 64)) $$,
  'P0001', 'quota_exceeded', 'reserva que passa de 100 MB é recusada'
);

-- Demo: limites menores e sem link público
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select lives_ok($$ select public.create_dataset('Exemplo') $$, 'demo cria dataset');
select throws_ok(
  $$ select public.reserve_version((select id from public.datasets limit 1), 'g.csv', 'csv', 6000000, repeat('a', 64), 1000, repeat('b', 64)) $$,
  'P0001', 'file_too_large', 'demo tem limite de 5 MB por arquivo'
);
select is((public.get_usage() ->> 'is_demo')::boolean, true, 'uso informa que é demo');

-- Imutabilidade (como dono do banco, simulando um bug numa RPC)
select pg_temp.logout();
update public.dataset_versions set status = 'ready', expires_at = null, ready_at = now(), row_count = 10, column_count = 2,
  schema = '{"columns":[{"name":"a","topValues":[{"value":"x","count":1}]}]}', parse_settings = '{}'
 where original_filename = 'vendas.csv';
select throws_ok($$ update public.dataset_versions set row_count = 99 where original_filename = 'vendas.csv' $$,
  'P0001', 'dataset_version_content_immutable', 'conteúdo de versão pronta não muda');
select throws_ok($$ update public.dataset_versions set original_sha256 = repeat('f', 64) where original_filename = 'vendas.csv' $$,
  'P0001', 'dataset_version_identity_immutable', 'identidade da versão não muda');

-- Apagar a versão: limpa o conteúdo e enfileira os arquivos
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok($$ select public.delete_version((select id from public.dataset_versions where original_filename = 'vendas.csv')) $$, 'Ana apaga a versão');
select pg_temp.logout();
select ok((select original_path is null and schema -> 'columns' -> 0 -> 'topValues' is null from public.dataset_versions where original_filename = 'vendas.csv'),
  'versão apagada perde caminhos e valores frequentes');
select is((select count(*)::int from public.storage_deletions d join public.workspaces w on w.id = d.workspace_id where d.done_at is null and w.owner_id = '11111111-1111-1111-1111-111111111111'), 2, 'os dois arquivos entram na fila de exclusão');

-- Link público
select is(public.get_shared_report('nao-e-um-token'), null, 'token inválido não devolve nada');
select pg_temp.logout();
set local role anon;
select throws_ok($$ select public.create_dataset('x') $$, '42501', null, 'anon não executa RPCs de conta');
select lives_ok($$ select public.get_shared_report(repeat('a', 64)) $$, 'anon pode consultar relatório compartilhado');
reset role;

-- Senha: só a própria pessoa descobre se tem senha (contas da demo/OAuth não têm)
update auth.users set encrypted_password = crypt('senha-forte-123', gen_salt('bf')) where id = '22222222-2222-2222-2222-222222222222';
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select ok(public.has_password(), 'com senha: has_password é verdadeiro');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select ok(not public.has_password(), 'demo sem senha: has_password é falso');
select pg_temp.logout();
set local role anon;
select throws_ok($$ select public.has_password() $$, '42501', null, 'anon não consulta has_password');
reset role;

-- Excluir a conta remove tudo
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok($$ select public.delete_my_account() $$, 'Ana exclui a própria conta');
select pg_temp.logout();
select is((select count(*)::int from public.workspaces where owner_id = '11111111-1111-1111-1111-111111111111'), 0, 'workspace da Ana some junto');

select * from finish();
rollback;
