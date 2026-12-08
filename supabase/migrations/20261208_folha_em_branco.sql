-- =====================================================================
-- Folha em Branco e Bizuário em pontos (08/12/2026)
-- bizuario_pontos: lista de pontos essenciais por tópico (por capítulo e geral),
--                  usada como gabarito na correção da folha.
-- folhas:          cada folha em branco escrita, com a correção em vermelho,
--                  as observações, a marcação de cada ponto e o percentual lembrado.
-- =====================================================================

create table if not exists public.bizuario_pontos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id_topico text not null default '',
  materia text not null default '',
  topico text not null default '',
  capitulo text not null default 'Geral',          -- capítulo da apostila ou "Geral"
  ordem integer not null default 0,
  titulo text not null default '',                 -- rótulo curto (pode aparecer como pista)
  conteudo text not null default '',               -- o ponto essencial (só aparece na correção)
  origem text not null default 'usuario',          -- usuario | rascunho | apostila
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists bizuario_pontos_topico_idx on public.bizuario_pontos (user_id, id_topico, ordem);

alter table public.bizuario_pontos enable row level security;
drop policy if exists bizuario_pontos_dono on public.bizuario_pontos;
create policy bizuario_pontos_dono on public.bizuario_pontos
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

comment on table public.bizuario_pontos is 'Bizuário em pontos por tópico: gabarito da correção da folha em branco (08/12/2026).';

create table if not exists public.folhas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id_topico text not null default '',
  materia text not null default '',
  topico text not null default '',
  tipo text not null default 'revisao',            -- revisao | ontem | livre
  data_folha date not null default current_date,
  segundos_escrita integer not null default 0,     -- tempo escrevendo (sem consulta)
  texto text not null default '',                  -- o que foi escrito de memória (preto)
  correcao_html text not null default '',          -- texto com os acréscimos em vermelho
  observacoes text not null default '',
  marcacoes jsonb not null default '{}'::jsonb,    -- { ponto_id: 'lembrei' | 'parcial' | 'esqueci' }
  total_pontos integer not null default 0,
  pontos_lembrados numeric not null default 0,     -- lembrei = 1, parcial = 0,5
  percentual numeric not null default 0,
  status text not null default 'escrita',          -- escrita | corrigida
  excluida boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists folhas_topico_idx on public.folhas (user_id, id_topico, data_folha desc);

alter table public.folhas enable row level security;
drop policy if exists folhas_dono on public.folhas;
create policy folhas_dono on public.folhas
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

comment on table public.folhas is 'Folhas em branco: texto de memória, correção em vermelho, observações e pontos lembrados (08/12/2026).';
