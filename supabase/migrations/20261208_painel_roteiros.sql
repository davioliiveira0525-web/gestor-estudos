-- =====================================================================
-- Roteiro escalonado do Painel (08/12/2026)
-- Um roteiro por tópico: blocos na ordem da apostila, cada um com
-- título e pergunta-gatilho (visíveis) e o gabarito (escondido até a
-- correção). O mesmo roteiro serve de espelho em todas as revisões.
-- =====================================================================
create table if not exists public.painel_roteiros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id_topico text not null default '',
  blocos jsonb not null default '[]'::jsonb,   -- [{id,titulo,pergunta,lista,quantidade,termos,pontos:[{texto,pagina}]}]
  fontes text[] not null default '{}',
  modelo text not null default '',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists painel_roteiros_unico on public.painel_roteiros (user_id, id_topico);
alter table public.painel_roteiros enable row level security;
drop policy if exists painel_roteiros_dono on public.painel_roteiros;
create policy painel_roteiros_dono on public.painel_roteiros
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
comment on table public.painel_roteiros is 'Roteiro escalonado da Folha em Branco: blocos, gatilhos e gabarito escondido por tópico (08/12/2026).';
