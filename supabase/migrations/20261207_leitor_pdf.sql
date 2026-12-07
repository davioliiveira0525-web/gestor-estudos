-- =====================================================================
-- Leitor de PDF (07/12/2026): documentos, marcações, posição e tempo de leitura
-- Cada linha = um documento do usuário (doc_id estável, derivado do nome do arquivo).
-- doc_id '__config__' guarda as preferências do leitor (atalhos, posição do cronômetro).
-- Os arquivos PDF ficam no bucket privado "leitor-pdfs", na pasta <user_id>/.
-- =====================================================================

create table if not exists public.leitor_documentos (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  doc_id text not null,
  nome text not null default '',
  origem text not null default 'usuario',          -- usuario | pasta | apostila | original ...
  materia text not null default '',
  topico text not null default '',
  caminho_storage text,                            -- <user_id>/<doc_id>.pdf
  tamanho bigint,
  paginas integer,
  anotacoes jsonb not null default '{}'::jsonb,    -- { id: {pag, tipo, cor, rects, texto, nota, ts, del} }
  posicao jsonb not null default '{}'::jsonb,      -- { pagina, fracao, zoom, ts }
  tempo jsonb not null default '{}'::jsonb,        -- { 'AAAA-MM-DD': { dispositivo: ms } }
  historico jsonb not null default '[]'::jsonb,    -- últimas sessões
  excluido boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, doc_id)
);

alter table public.leitor_documentos enable row level security;

drop policy if exists leitor_documentos_dono on public.leitor_documentos;
create policy leitor_documentos_dono on public.leitor_documentos
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

comment on table public.leitor_documentos is 'Leitor de PDF do Gestor: marcações, notas, última posição e tempo efetivo de leitura por documento (07/12/2026).';

-- bucket privado para os PDFs (até 100 MB por arquivo)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('leitor-pdfs', 'leitor-pdfs', false, 104857600, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists leitor_pdfs_ler on storage.objects;
drop policy if exists leitor_pdfs_inserir on storage.objects;
drop policy if exists leitor_pdfs_atualizar on storage.objects;
drop policy if exists leitor_pdfs_apagar on storage.objects;

create policy leitor_pdfs_ler on storage.objects for select to authenticated
  using (bucket_id = 'leitor-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy leitor_pdfs_inserir on storage.objects for insert to authenticated
  with check (bucket_id = 'leitor-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy leitor_pdfs_atualizar on storage.objects for update to authenticated
  using (bucket_id = 'leitor-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy leitor_pdfs_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'leitor-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
