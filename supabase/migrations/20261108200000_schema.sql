-- Data Cruncher — esquema inicial.
-- Princípios: o cliente só LÊ (RLS com políticas de leitura); toda gravação passa por RPC
-- (migração seguinte). Toda tabela filha carrega workspace_id com chave estrangeira composta,
-- então é impossível apontar para algo de outro workspace.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Identidade
-- ---------------------------------------------------------------------------
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint workspaces_one_per_owner unique (owner_id)
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members (user_id);

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 120),
  locale text not null default 'pt-BR' check (locale in ('pt-BR', 'en')),
  terms_version text check (char_length(terms_version) <= 20),
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Dados
-- ---------------------------------------------------------------------------
create table public.datasets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  source text not null default 'upload' check (source in ('upload', 'sample')),
  sample_key text check (sample_key ~ '^[a-z0-9-]{1,40}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint datasets_ws_id unique (workspace_id, id)
);
create index datasets_ws_idx on public.datasets (workspace_id) where deleted_at is null;

create table public.dataset_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  dataset_id uuid not null,
  version_number integer not null check (version_number > 0),
  status text not null check (status in ('uploading', 'ready', 'failed', 'deleted')),
  expires_at timestamptz,
  original_filename text not null check (char_length(original_filename) between 1 and 255),
  original_format text not null check (original_format in ('csv', 'xlsx')),
  original_size bigint not null check (original_size > 0 and original_size <= 26214400),
  original_sha256 text not null check (original_sha256 ~ '^[0-9a-f]{64}$'),
  original_path text,
  normalized_size bigint check (normalized_size > 0 and normalized_size <= 26214400),
  normalized_sha256 text check (normalized_sha256 ~ '^[0-9a-f]{64}$'),
  normalized_path text,
  row_count bigint check (row_count >= 0),
  column_count integer check (column_count between 1 and 500),
  parse_settings jsonb check (pg_column_size(parse_settings) <= 65536),
  schema jsonb check (pg_column_size(schema) <= 262144),
  quality jsonb check (pg_column_size(quality) <= 65536),
  preview jsonb check (pg_column_size(preview) <= 131072),
  parser_version text check (char_length(parser_version) <= 40),
  engine_version text check (char_length(engine_version) <= 40),
  failure_reason text check (char_length(failure_reason) <= 120),
  -- Sem FK: a exclusão em cascata da conta não pode depender da ordem de anulação.
  created_by uuid,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  deleted_at timestamptz,
  constraint dataset_versions_ws_id unique (workspace_id, id),
  constraint dataset_versions_number unique (dataset_id, version_number),
  constraint dataset_versions_dataset_fk foreign key (workspace_id, dataset_id)
    references public.datasets (workspace_id, id) on delete cascade,
  constraint dataset_versions_ready_complete check (
    status <> 'ready' or (
      original_path is not null and normalized_path is not null and normalized_size is not null
      and normalized_sha256 is not null and row_count is not null and column_count is not null
      and schema is not null and parse_settings is not null and ready_at is not null
    )
  ),
  constraint dataset_versions_uploading_expires check (status <> 'uploading' or expires_at is not null)
);
create index dataset_versions_dataset_idx on public.dataset_versions (dataset_id, version_number desc);
create index dataset_versions_uploading_idx on public.dataset_versions (expires_at) where status = 'uploading';

create table public.dataset_terms (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  dataset_id uuid not null,
  term text not null check (char_length(term) between 1 and 80),
  term_norm text not null check (char_length(term_norm) between 1 and 80),
  kind text not null check (kind in ('column', 'value', 'metric')),
  target jsonb not null check (pg_column_size(target) <= 4096),
  created_at timestamptz not null default now(),
  constraint dataset_terms_unique unique (dataset_id, term_norm),
  constraint dataset_terms_dataset_fk foreign key (workspace_id, dataset_id)
    references public.datasets (workspace_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Investigação
-- ---------------------------------------------------------------------------
create table public.investigations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  dataset_id uuid not null,
  version_id uuid not null,
  question text not null check (char_length(question) between 1 and 1000),
  locale text not null default 'pt-BR' check (locale in ('pt-BR', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint investigations_ws_id unique (workspace_id, id),
  constraint investigations_dataset_fk foreign key (workspace_id, dataset_id)
    references public.datasets (workspace_id, id) on delete cascade,
  constraint investigations_version_fk foreign key (workspace_id, version_id)
    references public.dataset_versions (workspace_id, id) on delete cascade
);
create index investigations_ws_idx on public.investigations (workspace_id, created_at desc);

create table public.analyses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  investigation_id uuid not null,
  position integer not null check (position >= 0),
  spec jsonb not null check (pg_column_size(spec) <= 32768),
  spec_hash text not null check (spec_hash ~ '^[0-9a-f]{64}$'),
  origin text not null check (origin in ('interpreter', 'builder', 'suggestion')),
  reasons jsonb check (pg_column_size(reasons) <= 16384),
  version_ids uuid[] not null check (cardinality(version_ids) between 1 and 2),
  status text not null check (status in ('done', 'failed')),
  result jsonb check (pg_column_size(result) <= 262144),
  provenance jsonb check (pg_column_size(provenance) <= 65536),
  result_hash text check (result_hash ~ '^[0-9a-f]{64}$'),
  failure_code text check (char_length(failure_code) <= 60),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  constraint analyses_ws_id unique (workspace_id, id),
  constraint analyses_investigation_fk foreign key (workspace_id, investigation_id)
    references public.investigations (workspace_id, id) on delete cascade,
  constraint analyses_done_has_result check (
    status <> 'done' or (result is not null and provenance is not null and result_hash is not null)
  )
);
create index analyses_investigation_idx on public.analyses (investigation_id, position);

create table public.conclusions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  investigation_id uuid not null,
  position integer not null check (position >= 0),
  body text not null check (char_length(body) between 1 and 4000),
  analysis_ids uuid[] not null check (cardinality(analysis_ids) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conclusions_investigation_fk foreign key (workspace_id, investigation_id)
    references public.investigations (workspace_id, id) on delete cascade
);
create index conclusions_investigation_idx on public.conclusions (investigation_id, position);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  investigation_id uuid,
  title text not null check (char_length(title) between 1 and 200),
  snapshot jsonb not null check (pg_column_size(snapshot) <= 524288),
  schema_version integer not null default 1 check (schema_version >= 1),
  author_locale text not null check (author_locale in ('pt-BR', 'en')),
  source_version_ids uuid[] not null check (cardinality(source_version_ids) between 1 and 20),
  share_token text unique check (share_token ~ '^[0-9a-f]{64}$'),
  share_enabled boolean not null default false,
  share_updated_at timestamptz,
  published_at timestamptz not null default now(),
  constraint reports_investigation_fk foreign key (workspace_id, investigation_id)
    references public.investigations (workspace_id, id) on delete set null (investigation_id),
  constraint reports_share_needs_token check (not share_enabled or share_token is not null)
);
create index reports_ws_idx on public.reports (workspace_id, published_at desc);

-- Arquivos a apagar no Storage. Sem FK: sobrevive à exclusão da conta para o cron terminar.
create table public.storage_deletions (
  id bigint generated always as identity primary key,
  workspace_id uuid not null,
  object_path text not null unique,
  enqueued_at timestamptz not null default now(),
  done_at timestamptz
);
create index storage_deletions_pending_idx on public.storage_deletions (workspace_id) where done_at is null;

-- Perguntas que o interpretador não entendeu (só texto e nomes de colunas, nunca dados).
create table public.unrecognized_questions (
  id bigint generated always as identity primary key,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  question text not null check (char_length(question) between 1 and 1000),
  column_names text[] not null default '{}' check (cardinality(column_names) <= 500),
  locale text not null check (locale in ('pt-BR', 'en')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Funções auxiliares (schema privado, não exposto pela API)
-- ---------------------------------------------------------------------------
create or replace function private.my_workspace_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select m.workspace_id from public.workspace_members m where m.user_id = auth.uid()
$$;

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

create trigger profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();
create trigger datasets_touch before update on public.datasets for each row execute function private.touch_updated_at();
create trigger investigations_touch before update on public.investigations for each row execute function private.touch_updated_at();
create trigger conclusions_touch before update on public.conclusions for each row execute function private.touch_updated_at();

-- Cadastro → workspace pessoal + membro + perfil. Anônimo (demo) → is_demo.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  ws uuid;
  loc text := case when new.raw_user_meta_data ->> 'locale' = 'en' then 'en' else 'pt-BR' end;
begin
  insert into public.workspaces (owner_id, name, is_demo)
  values (new.id, case when loc = 'en' then 'My workspace' else 'Meu espaço' end, coalesce(new.is_anonymous, false))
  returning id into ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, new.id, 'owner');
  insert into public.profiles (user_id, locale) values (new.id, loc);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Demo convertida em conta de verdade → deixa de ser demo.
create or replace function private.handle_user_converted()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.is_anonymous is distinct from new.is_anonymous then
    update public.workspaces set is_demo = coalesce(new.is_anonymous, false) where owner_id = new.id;
  end if;
  return new;
end $$;

create trigger on_auth_user_converted after update of is_anonymous on auth.users
  for each row execute function private.handle_user_converted();

-- Imutabilidade de versões: identidade congela; versão pronta só pode virar "deleted".
create or replace function private.guard_dataset_version()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.dataset_id <> old.dataset_id or new.workspace_id <> old.workspace_id
     or new.version_number <> old.version_number or new.original_sha256 <> old.original_sha256
     or new.original_size <> old.original_size or new.original_format <> old.original_format
     or new.created_at <> old.created_at then
    raise exception 'dataset_version_identity_immutable';
  end if;
  if old.status in ('failed', 'deleted') and new.status <> old.status then
    raise exception 'dataset_version_final_status';
  end if;
  if old.status = 'ready' then
    if new.status not in ('ready', 'deleted') then raise exception 'dataset_version_final_status'; end if;
    if new.normalized_sha256 is distinct from old.normalized_sha256
       or new.row_count is distinct from old.row_count
       or (new.status = 'ready' and (new.schema is distinct from old.schema or new.parse_settings is distinct from old.parse_settings or new.preview is distinct from old.preview)) then
      raise exception 'dataset_version_content_immutable';
    end if;
  end if;
  return new;
end $$;

create trigger dataset_versions_guard before update on public.dataset_versions
  for each row execute function private.guard_dataset_version();

-- Todo arquivo de uma versão que falha, é apagada ou removida entra na fila do Storage.
create or replace function private.enqueue_version_files()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and new.status in ('failed', 'deleted') and old.status <> new.status) then
    insert into public.storage_deletions (workspace_id, object_path)
    select old.workspace_id, p from unnest(array[old.original_path, old.normalized_path]) p where p is not null
    on conflict (object_path) do nothing;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create trigger dataset_versions_enqueue_update after update on public.dataset_versions
  for each row execute function private.enqueue_version_files();
create trigger dataset_versions_enqueue_delete before delete on public.dataset_versions
  for each row execute function private.enqueue_version_files();

-- Análises: só inserção (o único campo mutável é "hidden").
create or replace function private.guard_analysis()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'hidden') <> (to_jsonb(old) - 'hidden') then
    raise exception 'analysis_immutable';
  end if;
  return new;
end $$;

create trigger analyses_guard before update on public.analyses
  for each row execute function private.guard_analysis();

-- Relatórios: o snapshot é congelado; só o compartilhamento muda.
create or replace function private.guard_report()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.snapshot <> old.snapshot or new.schema_version <> old.schema_version
     or new.published_at <> old.published_at or new.title <> old.title
     or new.source_version_ids <> old.source_version_ids or new.author_locale <> old.author_locale
     or new.workspace_id <> old.workspace_id then
    raise exception 'report_snapshot_immutable';
  end if;
  return new;
end $$;

create trigger reports_guard before update on public.reports
  for each row execute function private.guard_report();

-- ---------------------------------------------------------------------------
-- RLS: leitura do próprio workspace. Nenhuma permissão de escrita para clientes.
-- ---------------------------------------------------------------------------
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.profiles enable row level security;
alter table public.datasets enable row level security;
alter table public.dataset_versions enable row level security;
alter table public.dataset_terms enable row level security;
alter table public.investigations enable row level security;
alter table public.analyses enable row level security;
alter table public.conclusions enable row level security;
alter table public.reports enable row level security;
alter table public.storage_deletions enable row level security;
alter table public.unrecognized_questions enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.workspaces, public.workspace_members, public.profiles, public.datasets,
  public.dataset_versions, public.dataset_terms, public.investigations, public.analyses,
  public.conclusions, public.reports, public.storage_deletions to authenticated;

create policy workspaces_read on public.workspaces for select to authenticated
  using (id in (select private.my_workspace_ids()));
create policy members_read on public.workspace_members for select to authenticated
  using (user_id = (select auth.uid()));
create policy profiles_read on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy datasets_read on public.datasets for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));
create policy dataset_versions_read on public.dataset_versions for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));
create policy dataset_terms_read on public.dataset_terms for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));
create policy investigations_read on public.investigations for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));
create policy analyses_read on public.analyses for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));
create policy conclusions_read on public.conclusions for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));
create policy reports_read on public.reports for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));
create policy storage_deletions_read on public.storage_deletions for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()) and done_at is null);
-- unrecognized_questions: sem política de leitura (só chave de serviço, para o /admin).

-- Funções novas não ficam executáveis por padrão; cada RPC concede explicitamente.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
-- As políticas de RLS chamam esta função com o papel de quem consulta. O schema "private" não é
-- exposto pela API, então a permissão abaixo não cria nenhuma rota nova.
grant usage on schema private to authenticated;
grant execute on function private.my_workspace_ids() to authenticated;
