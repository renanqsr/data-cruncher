-- RPCs: as ÚNICAS portas de gravação do cliente. Todas security definer com search_path vazio,
-- conferem o usuário, o workspace, os limites e o formato. Erros saem como códigos estáveis
-- (mensagem da exceção) que o app traduz.

-- ---------------------------------------------------------------------------
-- Auxiliares
-- ---------------------------------------------------------------------------
create or replace function private.fail(code text)
returns void language plpgsql set search_path = ''
as $$ begin raise exception using message = code, errcode = 'P0001'; end $$;

create or replace function private.require_user()
returns uuid language plpgsql stable set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then perform private.fail('not_authenticated'); end if;
  return uid;
end $$;

create or replace function private.is_anonymous_user()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select u.is_anonymous from auth.users u where u.id = auth.uid()), false) $$;

create or replace function private.my_workspace()
returns uuid language plpgsql stable security definer set search_path = ''
as $$
declare ws uuid;
begin
  perform private.require_user();
  select m.workspace_id into ws from public.workspace_members m
   where m.user_id = auth.uid() and m.role = 'owner' limit 1;
  if ws is null then perform private.fail('no_workspace'); end if;
  return ws;
end $$;

-- Limites. Demo (sessão anônima) tem limites bem menores.
create or replace function private.limits()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select case when private.is_anonymous_user() then
    jsonb_build_object('csv_bytes', 5242880, 'xlsx_bytes', 5242880, 'quota_bytes', 10485760,
                       'versions_per_day', 10, 'datasets', 5, 'analyses_per_10min', 60, 'reports_per_day', 10)
  else
    jsonb_build_object('csv_bytes', 26214400, 'xlsx_bytes', 10485760, 'quota_bytes', 104857600,
                       'versions_per_day', 50, 'datasets', 100, 'analyses_per_10min', 200, 'reports_per_day', 50)
  end
$$;

-- Teto global de armazenamento (o plano grátis tem 1 GB de Storage).
create or replace function private.global_cap_bytes()
returns bigint language sql immutable set search_path = ''
as $$ select 838860800::bigint $$; -- 800 MiB

create or replace function private.used_bytes(ws uuid)
returns bigint language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(v.original_size + coalesce(v.normalized_size, 0)), 0)::bigint
    from public.dataset_versions v
   where v.workspace_id = ws and (v.status = 'ready' or (v.status = 'uploading' and v.expires_at > now()))
$$;

create or replace function private.object_size(path text)
returns bigint language sql stable security definer set search_path = ''
as $$
  select (o.metadata ->> 'size')::bigint from storage.objects o
   where o.bucket_id = 'datasets' and o.name = path
$$;

create or replace function private.random_token()
returns text language sql volatile set search_path = ''
as $$ select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') $$;

-- ---------------------------------------------------------------------------
-- Perfil e conta
-- ---------------------------------------------------------------------------
create or replace function public.update_profile(p_locale text default null, p_display_name text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare uid uuid := private.require_user();
begin
  if p_locale is not null and p_locale not in ('pt-BR', 'en') then perform private.fail('invalid_locale'); end if;
  update public.profiles
     set locale = coalesce(p_locale, locale),
         display_name = coalesce(nullif(trim(p_display_name), ''), display_name)
   where user_id = uid;
  -- O idioma também vai para os metadados do usuário: os e-mails usam {{ .Data.locale }}.
  if p_locale is not null then
    update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('locale', p_locale)
     where id = uid;
  end if;
end $$;

create or replace function public.accept_terms(p_version text)
returns void language plpgsql security definer set search_path = ''
as $$
declare uid uuid := private.require_user();
begin
  if p_version is null or char_length(p_version) > 20 then perform private.fail('invalid_terms_version'); end if;
  update public.profiles set terms_version = p_version, terms_accepted_at = now() where user_id = uid;
end $$;

-- Exclui a conta e tudo dela. Os arquivos vão para a fila do Storage (trigger) e o cron apaga.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = ''
as $$
declare uid uuid := private.require_user();
begin
  delete from auth.users where id = uid;
end $$;

-- ---------------------------------------------------------------------------
-- Datasets e versões
-- ---------------------------------------------------------------------------
create or replace function public.create_dataset(p_name text, p_source text default 'upload', p_sample_key text default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  ws uuid := private.my_workspace();
  lim jsonb := private.limits();
  new_id uuid;
begin
  if p_name is null or char_length(trim(p_name)) not between 1 and 200 then perform private.fail('invalid_name'); end if;
  if p_source not in ('upload', 'sample') then perform private.fail('invalid_source'); end if;
  if (select count(*) from public.datasets d where d.workspace_id = ws and d.deleted_at is null) >= (lim ->> 'datasets')::int then
    perform private.fail('dataset_limit');
  end if;
  insert into public.datasets (workspace_id, name, source, sample_key)
  values (ws, trim(p_name), p_source, case when p_source = 'sample' then p_sample_key end)
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.rename_dataset(p_dataset_id uuid, p_name text)
returns void language plpgsql security definer set search_path = ''
as $$
declare ws uuid := private.my_workspace();
begin
  if p_name is null or char_length(trim(p_name)) not between 1 and 200 then perform private.fail('invalid_name'); end if;
  update public.datasets set name = trim(p_name) where id = p_dataset_id and workspace_id = ws and deleted_at is null;
  if not found then perform private.fail('dataset_not_found'); end if;
end $$;

-- Reserva uma versão: confere tamanho, cota (com trava) e frequência; devolve os caminhos de envio.
-- O navegador já leu o arquivo e gerou o Parquet, então os dois tamanhos e hashes são conhecidos.
create or replace function public.reserve_version(
  p_dataset_id uuid, p_filename text, p_format text,
  p_original_size bigint, p_original_sha256 text,
  p_normalized_size bigint, p_normalized_sha256 text
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  ws uuid := private.my_workspace();
  lim jsonb := private.limits();
  uid uuid := auth.uid();
  next_number int;
  vid uuid := gen_random_uuid();
  ext text;
  orig_path text;
  norm_path text;
  exp timestamptz := now() + interval '30 minutes';
  total_needed bigint := coalesce(p_original_size, 0) + coalesce(p_normalized_size, 0);
begin
  if not exists (select 1 from public.datasets d where d.id = p_dataset_id and d.workspace_id = ws and d.deleted_at is null) then
    perform private.fail('dataset_not_found');
  end if;
  if p_format not in ('csv', 'xlsx') then perform private.fail('invalid_format'); end if;
  if p_filename is null or char_length(p_filename) not between 1 and 255 then perform private.fail('invalid_filename'); end if;
  if p_original_sha256 !~ '^[0-9a-f]{64}$' or p_normalized_sha256 !~ '^[0-9a-f]{64}$' then perform private.fail('invalid_hash'); end if;
  if p_original_size is null or p_original_size <= 0
     or p_original_size > (lim ->> (case p_format when 'csv' then 'csv_bytes' else 'xlsx_bytes' end))::bigint then
    perform private.fail('file_too_large');
  end if;
  if p_normalized_size is null or p_normalized_size <= 0 or p_normalized_size > 26214400 then
    perform private.fail('file_too_large');
  end if;

  -- Uma reserva por vez por workspace, e o teto global serializado.
  perform pg_advisory_xact_lock(hashtextextended(ws::text, 0));
  perform pg_advisory_xact_lock(4242);

  if (select count(*) from public.dataset_versions v where v.workspace_id = ws and v.created_at > now() - interval '1 day')
     >= (lim ->> 'versions_per_day')::int then
    perform private.fail('too_many_uploads');
  end if;
  if private.used_bytes(ws) + total_needed > (lim ->> 'quota_bytes')::bigint then
    perform private.fail('quota_exceeded');
  end if;
  if (select coalesce(sum(v.original_size + coalesce(v.normalized_size, 0)), 0) from public.dataset_versions v
       where v.status = 'ready' or (v.status = 'uploading' and v.expires_at > now())) + total_needed > private.global_cap_bytes() then
    perform private.fail('storage_full');
  end if;

  select coalesce(max(v.version_number), 0) + 1 into next_number from public.dataset_versions v where v.dataset_id = p_dataset_id;
  ext := case p_format when 'csv' then 'csv' else 'xlsx' end;
  orig_path := ws || '/' || p_dataset_id || '/' || vid || '/original.' || ext;
  norm_path := ws || '/' || p_dataset_id || '/' || vid || '/normalized.parquet';

  insert into public.dataset_versions (
    id, workspace_id, dataset_id, version_number, status, expires_at,
    original_filename, original_format, original_size, original_sha256, original_path,
    normalized_size, normalized_sha256, normalized_path, created_by
  ) values (
    vid, ws, p_dataset_id, next_number, 'uploading', exp,
    p_filename, p_format, p_original_size, p_original_sha256, orig_path,
    p_normalized_size, p_normalized_sha256, norm_path, uid
  );

  return jsonb_build_object('version_id', vid, 'version_number', next_number,
    'original_path', orig_path, 'normalized_path', norm_path, 'expires_at', exp);
end $$;

-- Conclui a versão: os dois arquivos precisam estar no Storage com o tamanho declarado.
create or replace function public.finalize_version(
  p_version_id uuid, p_row_count bigint, p_column_count int,
  p_parse_settings jsonb, p_schema jsonb, p_quality jsonb, p_preview jsonb,
  p_parser_version text, p_engine_version text
) returns void language plpgsql security definer set search_path = ''
as $$
declare
  ws uuid := private.my_workspace();
  v public.dataset_versions;
begin
  select * into v from public.dataset_versions where id = p_version_id and workspace_id = ws for update;
  if not found then perform private.fail('version_not_found'); end if;
  if v.status <> 'uploading' then perform private.fail('version_not_uploading'); end if;
  if v.expires_at <= now() then perform private.fail('upload_expired'); end if;
  if private.object_size(v.original_path) is distinct from v.original_size
     or private.object_size(v.normalized_path) is distinct from v.normalized_size then
    perform private.fail('upload_incomplete');
  end if;
  if jsonb_typeof(p_schema) <> 'object' or jsonb_typeof(p_parse_settings) <> 'object' then
    perform private.fail('invalid_metadata');
  end if;
  if p_row_count is null or p_row_count < 0 or p_column_count is null or p_column_count not between 1 and 500 then
    perform private.fail('invalid_metadata');
  end if;

  update public.dataset_versions set
    status = 'ready', expires_at = null, ready_at = now(),
    row_count = p_row_count, column_count = p_column_count,
    parse_settings = p_parse_settings, schema = p_schema, quality = p_quality, preview = p_preview,
    parser_version = left(p_parser_version, 40), engine_version = left(p_engine_version, 40)
  where id = p_version_id;
end $$;

create or replace function public.fail_version(p_version_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare ws uuid := private.my_workspace();
begin
  update public.dataset_versions
     set status = 'failed', expires_at = null, failure_reason = left(coalesce(p_reason, 'unknown'), 120)
   where id = p_version_id and workspace_id = ws and status = 'uploading';
  if not found then perform private.fail('version_not_uploading'); end if;
end $$;

-- Apaga de verdade o conteúdo; mantém nome, número e hashes para os relatórios publicados.
create or replace function public.delete_version(p_version_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare ws uuid := private.my_workspace();
begin
  update public.dataset_versions set
    status = 'deleted', deleted_at = now(), preview = null, quality = null,
    schema = case when schema ? 'columns' then
      jsonb_set(schema, '{columns}', (select coalesce(jsonb_agg(c - 'topValues' - 'min' - 'max'), '[]'::jsonb) from jsonb_array_elements(schema -> 'columns') c))
      else schema end,
    original_path = null, normalized_path = null
  where id = p_version_id and workspace_id = ws and status = 'ready';
  if not found then perform private.fail('version_not_found'); end if;
end $$;

create or replace function public.delete_dataset(p_dataset_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  ws uuid := private.my_workspace();
  vid uuid;
begin
  if not exists (select 1 from public.datasets where id = p_dataset_id and workspace_id = ws and deleted_at is null) then
    perform private.fail('dataset_not_found');
  end if;
  update public.dataset_versions set status = 'failed', expires_at = null, failure_reason = 'dataset_deleted'
   where dataset_id = p_dataset_id and status = 'uploading';
  for vid in select id from public.dataset_versions where dataset_id = p_dataset_id and status = 'ready' loop
    perform public.delete_version(vid);
  end loop;
  delete from public.dataset_terms where dataset_id = p_dataset_id;
  update public.datasets set deleted_at = now() where id = p_dataset_id;
end $$;

-- Marca como concluídas as exclusões cujo objeto já não existe no Storage.
create or replace function public.complete_storage_deletions(p_paths text[])
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  ws uuid := private.my_workspace();
  n integer;
begin
  update public.storage_deletions d set done_at = now()
   where d.workspace_id = ws and d.done_at is null and d.object_path = any (p_paths)
     and not exists (select 1 from storage.objects o where o.bucket_id = 'datasets' and o.name = d.object_path);
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Dicionário de termos
-- ---------------------------------------------------------------------------
create or replace function public.upsert_term(p_dataset_id uuid, p_term text, p_term_norm text, p_kind text, p_target jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  ws uuid := private.my_workspace();
  tid uuid;
begin
  if not exists (select 1 from public.datasets where id = p_dataset_id and workspace_id = ws and deleted_at is null) then
    perform private.fail('dataset_not_found');
  end if;
  if p_kind not in ('column', 'value', 'metric') or jsonb_typeof(p_target) <> 'object' then perform private.fail('invalid_term'); end if;
  if char_length(coalesce(trim(p_term), '')) not between 1 and 80 or char_length(coalesce(p_term_norm, '')) not between 1 and 80 then
    perform private.fail('invalid_term');
  end if;
  if (select count(*) from public.dataset_terms where dataset_id = p_dataset_id) >= 200 then perform private.fail('term_limit'); end if;
  insert into public.dataset_terms (workspace_id, dataset_id, term, term_norm, kind, target)
  values (ws, p_dataset_id, trim(p_term), p_term_norm, p_kind, p_target)
  on conflict (dataset_id, term_norm) do update set term = excluded.term, kind = excluded.kind, target = excluded.target
  returning id into tid;
  return tid;
end $$;

create or replace function public.delete_term(p_term_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare ws uuid := private.my_workspace();
begin
  delete from public.dataset_terms where id = p_term_id and workspace_id = ws;
  if not found then perform private.fail('term_not_found'); end if;
end $$;

-- ---------------------------------------------------------------------------
-- Investigações, análises e conclusões
-- ---------------------------------------------------------------------------
create or replace function public.create_investigation(p_version_id uuid, p_question text, p_locale text default 'pt-BR')
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  ws uuid := private.my_workspace();
  ds uuid;
  iid uuid;
begin
  select v.dataset_id into ds from public.dataset_versions v where v.id = p_version_id and v.workspace_id = ws and v.status = 'ready';
  if ds is null then perform private.fail('version_not_ready'); end if;
  if p_question is null or char_length(trim(p_question)) not between 1 and 1000 then perform private.fail('invalid_question'); end if;
  if p_locale not in ('pt-BR', 'en') then perform private.fail('invalid_locale'); end if;
  if (select count(*) from public.investigations where workspace_id = ws and created_at > now() - interval '1 day') >= 200 then
    perform private.fail('too_many_investigations');
  end if;
  insert into public.investigations (workspace_id, dataset_id, version_id, question, locale)
  values (ws, ds, p_version_id, trim(p_question), p_locale) returning id into iid;
  return iid;
end $$;

create or replace function public.update_investigation_question(p_investigation_id uuid, p_question text)
returns void language plpgsql security definer set search_path = ''
as $$
declare ws uuid := private.my_workspace();
begin
  if p_question is null or char_length(trim(p_question)) not between 1 and 1000 then perform private.fail('invalid_question'); end if;
  update public.investigations set question = trim(p_question) where id = p_investigation_id and workspace_id = ws;
  if not found then perform private.fail('investigation_not_found'); end if;
end $$;

create or replace function public.delete_investigation(p_investigation_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare ws uuid := private.my_workspace();
begin
  delete from public.investigations where id = p_investigation_id and workspace_id = ws;
  if not found then perform private.fail('investigation_not_found'); end if;
end $$;

-- Grava uma análise calculada no navegador (só inserção; recalcular cria outra linha).
create or replace function public.save_analysis(
  p_investigation_id uuid, p_spec jsonb, p_spec_hash text, p_origin text, p_reasons jsonb,
  p_version_ids uuid[], p_status text, p_result jsonb, p_provenance jsonb, p_result_hash text,
  p_failure_code text default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  ws uuid := private.my_workspace();
  lim jsonb := private.limits();
  inv public.investigations;
  aid uuid;
  next_pos int;
begin
  select * into inv from public.investigations where id = p_investigation_id and workspace_id = ws;
  if not found then perform private.fail('investigation_not_found'); end if;
  if jsonb_typeof(p_spec) <> 'object' or (p_spec ->> 'v') is distinct from '1' then perform private.fail('invalid_spec'); end if;
  if p_status not in ('done', 'failed') or p_origin not in ('interpreter', 'builder', 'suggestion') then perform private.fail('invalid_analysis'); end if;
  if cardinality(p_version_ids) not between 1 and 2 then perform private.fail('invalid_versions'); end if;
  -- Toda versão usada precisa ser do mesmo arquivo da investigação e estar pronta.
  if exists (
    select 1 from unnest(p_version_ids) x
     where not exists (select 1 from public.dataset_versions v
                        where v.id = x and v.workspace_id = ws and v.dataset_id = inv.dataset_id and v.status = 'ready')
  ) then perform private.fail('invalid_versions'); end if;
  if (select count(*) from public.analyses a where a.workspace_id = ws and a.created_at > now() - interval '10 minutes')
     >= (lim ->> 'analyses_per_10min')::int then
    perform private.fail('too_many_analyses');
  end if;
  if (select count(*) from public.analyses a where a.investigation_id = p_investigation_id) >= 100 then
    perform private.fail('analysis_limit');
  end if;
  select coalesce(max(position), -1) + 1 into next_pos from public.analyses where investigation_id = p_investigation_id;
  insert into public.analyses (workspace_id, investigation_id, position, spec, spec_hash, origin, reasons, version_ids,
                               status, result, provenance, result_hash, failure_code)
  values (ws, p_investigation_id, next_pos, p_spec, p_spec_hash, p_origin, p_reasons, p_version_ids,
          p_status, p_result, p_provenance, p_result_hash, left(p_failure_code, 60))
  returning id into aid;
  update public.investigations set updated_at = now() where id = p_investigation_id;
  return aid;
end $$;

create or replace function public.hide_analysis(p_analysis_id uuid, p_hidden boolean default true)
returns void language plpgsql security definer set search_path = ''
as $$
declare ws uuid := private.my_workspace();
begin
  update public.analyses set hidden = p_hidden where id = p_analysis_id and workspace_id = ws;
  if not found then perform private.fail('analysis_not_found'); end if;
end $$;

-- Substitui as conclusões da investigação. p_items: [{"body": "...", "analysis_ids": ["..."]}]
create or replace function public.save_conclusions(p_investigation_id uuid, p_items jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  ws uuid := private.my_workspace();
  item jsonb;
  pos int := 0;
  ids uuid[];
begin
  if not exists (select 1 from public.investigations where id = p_investigation_id and workspace_id = ws) then
    perform private.fail('investigation_not_found');
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 20 then perform private.fail('invalid_conclusions'); end if;
  delete from public.conclusions where investigation_id = p_investigation_id;
  for item in select * from jsonb_array_elements(p_items) loop
    select array_agg(x::uuid) into ids from jsonb_array_elements_text(item -> 'analysis_ids') x;
    if ids is null or cardinality(ids) = 0 then perform private.fail('conclusion_needs_evidence'); end if;
    if exists (select 1 from unnest(ids) x where not exists (
         select 1 from public.analyses a where a.id = x and a.investigation_id = p_investigation_id and a.status = 'done' and not a.hidden)) then
      perform private.fail('conclusion_needs_evidence');
    end if;
    if char_length(coalesce(trim(item ->> 'body'), '')) not between 1 and 4000 then perform private.fail('invalid_conclusions'); end if;
    insert into public.conclusions (workspace_id, investigation_id, position, body, analysis_ids)
    values (ws, p_investigation_id, pos, trim(item ->> 'body'), ids);
    pos := pos + 1;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Relatórios
-- ---------------------------------------------------------------------------
-- Publica: o snapshot é montado AQUI, a partir das linhas gravadas (o cliente não envia conteúdo).
create or replace function public.publish_report(p_investigation_id uuid, p_title text default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  ws uuid := private.my_workspace();
  lim jsonb := private.limits();
  inv public.investigations;
  used_ids uuid[];
  version_ids uuid[];
  snap jsonb;
  rid uuid;
begin
  select * into inv from public.investigations where id = p_investigation_id and workspace_id = ws;
  if not found then perform private.fail('investigation_not_found'); end if;
  if not exists (select 1 from public.conclusions where investigation_id = p_investigation_id) then
    perform private.fail('report_needs_conclusion');
  end if;
  if (select count(*) from public.reports where workspace_id = ws and published_at > now() - interval '1 day') >= (lim ->> 'reports_per_day')::int then
    perform private.fail('too_many_reports');
  end if;

  select array_agg(distinct x) into used_ids from public.conclusions c, unnest(c.analysis_ids) x where c.investigation_id = p_investigation_id;
  select array_agg(distinct x) into version_ids from public.analyses a, unnest(a.version_ids) x where a.id = any (used_ids);

  snap := jsonb_build_object(
    'v', 1,
    'question', inv.question,
    'authorLocale', inv.locale,
    'publishedAt', now(),
    'conclusions', (select coalesce(jsonb_agg(jsonb_build_object('position', c.position, 'body', c.body, 'analysisIds', to_jsonb(c.analysis_ids)) order by c.position), '[]'::jsonb)
                      from public.conclusions c where c.investigation_id = p_investigation_id),
    'analyses', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', a.id, 'position', a.position, 'spec', a.spec, 'origin', a.origin, 'reasons', a.reasons,
                    'versionIds', to_jsonb(a.version_ids), 'result', a.result, 'provenance', a.provenance,
                    'resultHash', a.result_hash, 'computedAt', a.created_at) order by a.position), '[]'::jsonb)
                   from public.analyses a where a.id = any (used_ids)),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object(
                  'versionId', v.id, 'datasetName', d.name, 'versionNumber', v.version_number,
                  'originalFilename', v.original_filename, 'originalFormat', v.original_format,
                  'originalSha256', v.original_sha256, 'normalizedSha256', v.normalized_sha256,
                  'rowCount', v.row_count, 'columnCount', v.column_count, 'readyAt', v.ready_at,
                  'parseSettings', v.parse_settings,
                  'columns', (select coalesce(jsonb_agg(c - 'topValues' - 'min' - 'max'), '[]'::jsonb) from jsonb_array_elements(v.schema -> 'columns') c)
                ) order by v.version_number), '[]'::jsonb)
                from public.dataset_versions v join public.datasets d on d.id = v.dataset_id
               where v.id = any (version_ids))
  );

  insert into public.reports (workspace_id, investigation_id, title, snapshot, schema_version, author_locale, source_version_ids)
  values (ws, p_investigation_id, left(coalesce(nullif(trim(p_title), ''), inv.question), 200), snap, 1, inv.locale, version_ids)
  returning id into rid;
  return rid;
end $$;

-- Liga/desliga o link público. Desligar invalida o link antigo; religar gera outro.
create or replace function public.set_report_share(p_report_id uuid, p_enabled boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  ws uuid := private.my_workspace();
  tok text;
begin
  if p_enabled and private.is_anonymous_user() then perform private.fail('demo_cannot_share'); end if;
  if p_enabled then
    update public.reports set share_enabled = true, share_token = coalesce(share_token, private.random_token()), share_updated_at = now()
     where id = p_report_id and workspace_id = ws returning share_token into tok;
  else
    update public.reports set share_enabled = false, share_token = null, share_updated_at = now()
     where id = p_report_id and workspace_id = ws;
  end if;
  if not found then perform private.fail('report_not_found'); end if;
  return tok;
end $$;

create or replace function public.delete_report(p_report_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare ws uuid := private.my_workspace();
begin
  delete from public.reports where id = p_report_id and workspace_id = ws;
  if not found then perform private.fail('report_not_found'); end if;
end $$;

-- Única função disponível sem login: o relatório compartilhado, se o link estiver ativo.
create or replace function public.get_shared_report(p_token text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare r public.reports;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select * into r from public.reports where share_token = p_token and share_enabled;
  if not found then return null; end if;
  return jsonb_build_object(
    'title', r.title, 'publishedAt', r.published_at, 'schemaVersion', r.schema_version, 'snapshot', r.snapshot,
    'deletedSources', (select coalesce(jsonb_agg(jsonb_build_object('versionId', v.id, 'deletedAt', v.deleted_at)), '[]'::jsonb)
                         from public.dataset_versions v where v.id = any (r.source_version_ids) and v.status = 'deleted')
  );
end $$;

-- ---------------------------------------------------------------------------
-- Uso, perguntas não entendidas
-- ---------------------------------------------------------------------------
create or replace function public.get_usage()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  ws uuid := private.my_workspace();
  lim jsonb := private.limits();
begin
  return lim || jsonb_build_object('used_bytes', private.used_bytes(ws), 'is_demo', private.is_anonymous_user(),
    'demo_expires_at', case when private.is_anonymous_user() then
      (select u.created_at + interval '7 days' from auth.users u where u.id = auth.uid()) end);
end $$;

create or replace function public.record_unrecognized_question(p_question text, p_columns text[], p_locale text)
returns void language plpgsql security definer set search_path = ''
as $$
declare ws uuid := private.my_workspace();
begin
  if p_question is null or char_length(trim(p_question)) not between 1 and 1000 then return; end if;
  if p_locale not in ('pt-BR', 'en') then return; end if;
  if (select count(*) from public.unrecognized_questions where workspace_id = ws and created_at > now() - interval '1 hour') >= 60 then return; end if;
  insert into public.unrecognized_questions (workspace_id, question, column_names, locale)
  values (ws, trim(p_question), coalesce(p_columns[1:500], '{}'), p_locale);
end $$;

-- ---------------------------------------------------------------------------
-- Manutenção (só a chave de serviço: cron diário)
-- ---------------------------------------------------------------------------
create or replace function public.purge_expired()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  expired int;
  demos int;
begin
  update public.dataset_versions set status = 'failed', expires_at = null, failure_reason = 'upload_expired'
   where status = 'uploading' and expires_at < now() - interval '1 hour';
  get diagnostics expired = row_count;
  delete from auth.users where is_anonymous and created_at < now() - interval '7 days';
  get diagnostics demos = row_count;
  return jsonb_build_object('expired_uploads', expired, 'deleted_demos', demos);
end $$;

create or replace function public.admin_stats()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'accounts', (select count(*) from auth.users where not coalesce(is_anonymous, false)),
    'demos', (select count(*) from auth.users where coalesce(is_anonymous, false)),
    'investigations', (select count(*) from public.investigations),
    'analyses', (select count(*) from public.analyses),
    'reports', (select count(*) from public.reports),
    'shared_reports', (select count(*) from public.reports where share_enabled),
    'unrecognized_questions', (select count(*) from public.unrecognized_questions),
    'storage_bytes', (select coalesce(sum(original_size + coalesce(normalized_size, 0)), 0) from public.dataset_versions where status = 'ready'),
    'storage_cap_bytes', private.global_cap_bytes(),
    'pending_storage_deletions', (select count(*) from public.storage_deletions where done_at is null)
  )
$$;

-- ---------------------------------------------------------------------------
-- Permissões: cada função é concedida explicitamente.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.update_profile(text, text), public.accept_terms(text), public.delete_my_account(),
  public.create_dataset(text, text, text), public.rename_dataset(uuid, text),
  public.reserve_version(uuid, text, text, bigint, text, bigint, text),
  public.finalize_version(uuid, bigint, int, jsonb, jsonb, jsonb, jsonb, text, text),
  public.fail_version(uuid, text), public.delete_version(uuid), public.delete_dataset(uuid),
  public.complete_storage_deletions(text[]),
  public.upsert_term(uuid, text, text, text, jsonb), public.delete_term(uuid),
  public.create_investigation(uuid, text, text), public.update_investigation_question(uuid, text),
  public.delete_investigation(uuid),
  public.save_analysis(uuid, jsonb, text, text, jsonb, uuid[], text, jsonb, jsonb, text, text),
  public.hide_analysis(uuid, boolean), public.save_conclusions(uuid, jsonb),
  public.publish_report(uuid, text), public.set_report_share(uuid, boolean), public.delete_report(uuid),
  public.get_usage(), public.record_unrecognized_question(text, text[], text)
to authenticated;

grant execute on function public.get_shared_report(text) to anon, authenticated;
grant execute on function public.purge_expired(), public.admin_stats() to service_role;
