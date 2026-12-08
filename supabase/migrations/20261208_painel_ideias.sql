-- =====================================================================
-- Painel de Ideias (08/12/2026): folha em branco em formato de mapa livre
-- paineis:       cada painel (ideias + ligações), a correção da IA e a análise
-- painel_fontes: texto extraído dos materiais do tópico (apostila, bizuário,
--                matriz, lei), guardado para não reler o PDF a cada correção
-- =====================================================================

create table if not exists public.paineis (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id_topico text not null default '',
  materia text not null default '',
  topico text not null default '',
  data_painel date not null default current_date,
  escopo text not null default '',                 -- ex.: "páginas 1-33" (vazio = tópico inteiro)
  segundos integer not null default 0,             -- tempo construindo o painel
  dados jsonb not null default '{}'::jsonb,        -- { nos: [...], ligacoes: [...], vista: {...} }
  correcao jsonb,                                  -- resposta da IA (nós, ligações, omissões, análise)
  cobertura numeric,                               -- % dos pontos essenciais lembrados
  precisao numeric,                                -- % do que escreveu que está correto
  status text not null default 'rascunho',         -- rascunho | corrigido
  excluido boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists paineis_topico_idx on public.paineis (user_id, id_topico, data_painel desc);
alter table public.paineis enable row level security;
drop policy if exists paineis_dono on public.paineis;
create policy paineis_dono on public.paineis
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table if not exists public.painel_fontes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id_topico text not null default '',
  tipo text not null default '',                   -- apostila | original | bizuario | matriz | tec | lei | outro
  nome text not null default '',
  assinatura text not null default '',             -- tamanho + data do arquivo (detecta versão nova)
  paginas integer,
  texto text not null default '',                  -- "[p. N]" marca o início de cada página
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists painel_fontes_unico on public.painel_fontes (user_id, id_topico, nome);
alter table public.painel_fontes enable row level security;
drop policy if exists painel_fontes_dono on public.painel_fontes;
create policy painel_fontes_dono on public.painel_fontes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

comment on table public.paineis is 'Painel de Ideias: folha em branco em mapa de ideias e ligações, com correção por IA (08/12/2026).';
comment on table public.painel_fontes is 'Texto extraído dos materiais do tópico para a correção por IA do Painel de Ideias (08/12/2026).';
