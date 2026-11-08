-- Bucket privado dos arquivos. Caminho: {workspace}/{dataset}/{versão}/original.{csv|xlsx}
-- e .../normalized.parquet. O nome do objeto nunca é o nome do arquivo do usuário.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'datasets', 'datasets', false, 26214400,
  array[
    'text/csv', 'text/plain', 'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.apache.parquet', 'application/octet-stream'
  ]
)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Ler: só arquivos de versões prontas do próprio workspace.
create policy datasets_objects_read on storage.objects for select to authenticated
using (
  bucket_id = 'datasets'
  and exists (
    select 1 from public.dataset_versions v
    where v.workspace_id in (select private.my_workspace_ids())
      and v.status = 'ready'
      and (v.original_path = storage.objects.name or v.normalized_path = storage.objects.name)
  )
);

-- Enviar: só para um caminho reservado por reserve_version, ainda válido.
-- Sem política de UPDATE: nada é sobrescrito.
create policy datasets_objects_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'datasets'
  and exists (
    select 1 from public.dataset_versions v
    where v.workspace_id in (select private.my_workspace_ids())
      and v.status = 'uploading'
      and v.expires_at > now()
      and (v.original_path = storage.objects.name or v.normalized_path = storage.objects.name)
  )
);

-- Apagar: só o que está na fila de exclusão do próprio workspace.
create policy datasets_objects_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'datasets'
  and exists (
    select 1 from public.storage_deletions d
    where d.object_path = storage.objects.name
      and d.done_at is null
      and d.workspace_id in (select private.my_workspace_ids())
  )
);
