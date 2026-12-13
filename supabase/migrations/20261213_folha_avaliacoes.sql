-- =====================================================================
-- Folha em Branco · avaliação externa (13/12/2026)
-- A IA saiu da plataforma: a folha é exportada (materiais + folha + prompt)
-- para qualquer IA, e o percentual de aproveitamento volta lançado à mão.
-- folha_avaliacoes: uma linha por revisão registrada (histórico por assunto).
-- O acompanhamento da Folha em Branco usa SÓ esta tabela (nada de questões).
-- =====================================================================
create table if not exists public.folha_avaliacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id_topico text not null default '',
  materia text not null default '',
  topico text not null default '',
  painel_id text not null default '',              -- painel (folha) avaliado, quando houver
  numero_revisao integer not null default 1,       -- 1ª, 2ª, 3ª revisão…
  percentual numeric not null check (percentual >= 0 and percentual <= 100),
  data_revisao date not null default current_date,
  observacao text not null default '',
  excluido boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists folha_avaliacoes_topico_idx on public.folha_avaliacoes (user_id, id_topico, data_revisao);
alter table public.folha_avaliacoes enable row level security;
drop policy if exists folha_avaliacoes_dono on public.folha_avaliacoes;
create policy folha_avaliacoes_dono on public.folha_avaliacoes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
comment on table public.folha_avaliacoes is 'Folha em Branco: percentual de aproveitamento lançado à mão após a análise por IA externa (13/12/2026).';
