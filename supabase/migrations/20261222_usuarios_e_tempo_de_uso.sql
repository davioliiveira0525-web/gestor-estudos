-- Usuários e tempo de uso (22/12/2026)
-- Cada conta grava só o próprio tempo. O painel com todas as contas responde apenas a quem está em privado.administradores.
-- Guarda tempo, horário, área do site e tipo de aparelho. Nunca conteúdo (folhas, notas, cartões, acertos).

create table if not exists privado.administradores (
  user_id uuid primary key references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now()
);
alter table privado.administradores enable row level security;
insert into privado.administradores (user_id)
select id from auth.users where lower(email) = 'davioliiveira0525@gmail.com' and email_confirmed_at is not null
on conflict do nothing;

create table if not exists public.uso_acessos (
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dia date not null,
  inicio timestamptz not null,
  fim timestamptz not null,
  segundos integer not null default 0,
  areas jsonb not null default '{}'::jsonb,
  aparelho text not null default 'Computador',
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id),
  constraint uso_acessos_tempo_chk check (fim >= inicio and segundos >= 0 and segundos <= extract(epoch from (fim - inicio)) + 60)
);
create index if not exists uso_acessos_dia_idx on public.uso_acessos (user_id, dia desc);

create table if not exists public.uso_presenca (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  visto_em timestamptz not null default now(),
  usando boolean not null default false,
  area text not null default '',
  aparelho text not null default 'Computador',
  ciente_em timestamptz
);
comment on table public.uso_acessos is 'Tempo de uso do Gestor por acesso (22/12/2026). Só tempo, área e aparelho; nenhum conteúdo.';
comment on table public.uso_presenca is 'Último sinal de cada conta e a data em que ela leu o aviso de acompanhamento (22/12/2026).';

alter table public.uso_acessos enable row level security;
alter table public.uso_presenca enable row level security;
create policy uso_acessos_sel on public.uso_acessos for select to authenticated using (user_id = (select auth.uid()));
create policy uso_presenca_sel on public.uso_presenca for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.uso_acessos, public.uso_presenca from anon, authenticated;
grant select on public.uso_acessos, public.uso_presenca to authenticated;

create or replace function privado.eh_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privado.administradores a where a.user_id = (select auth.uid()))
$$;
revoke all on function privado.eh_admin() from public, anon, authenticated;

-- situação da própria conta: se é administradora e se já leu o aviso
create or replace function public.uso_situacao() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when (select auth.uid()) is null then null else jsonb_build_object(
    'admin', privado.eh_admin(),
    'ciente', privado.eh_admin() or exists (select 1 from public.uso_presenca p where p.user_id = (select auth.uid()) and p.ciente_em is not null)
  ) end
$$;

create or replace function public.uso_ciente() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'nao autenticado' using errcode = '42501'; end if;
  insert into public.uso_presenca (user_id, ciente_em) values (auth.uid(), now())
  on conflict (user_id) do update set ciente_em = coalesce(public.uso_presenca.ciente_em, now());
end $$;

-- grava o tempo do próprio usuário e o sinal de presença. Sem o aviso lido, não grava nada.
create or replace function public.uso_registrar(p_acessos jsonb, p_usando boolean, p_area text, p_aparelho text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); r record; v_ini timestamptz; v_fim timestamptz; v_ap text := left(coalesce(nullif(p_aparelho, ''), 'Computador'), 20);
begin
  if v_uid is null then raise exception 'nao autenticado' using errcode = '42501'; end if;
  if not privado.eh_admin() and not exists (select 1 from public.uso_presenca where user_id = v_uid and ciente_em is not null) then return false; end if;
  for r in select * from jsonb_to_recordset(coalesce(p_acessos, '[]'::jsonb)) as x(id uuid, dia date, ini timestamptz, fim timestamptz, seg integer, areas jsonb) limit 60 loop
    v_fim := least(r.fim, now()); v_ini := least(r.ini, v_fim);
    if r.id is null or v_ini < now() - interval '35 days' or v_fim - v_ini > interval '24 hours' then continue; end if;
    insert into public.uso_acessos (id, user_id, dia, inicio, fim, segundos, areas, aparelho)
    values (r.id, v_uid, (v_ini at time zone 'America/Sao_Paulo')::date, v_ini, v_fim,
            greatest(0, least(coalesce(r.seg, 0), ceil(extract(epoch from (v_fim - v_ini)))::int)),
            case when jsonb_typeof(r.areas) = 'object' and length(r.areas::text) < 600 then r.areas else '{}'::jsonb end, v_ap)
    on conflict (user_id, id) do update set
      fim = greatest(public.uso_acessos.fim, excluded.fim),
      segundos = greatest(public.uso_acessos.segundos, excluded.segundos),
      areas = case when excluded.segundos >= public.uso_acessos.segundos then excluded.areas else public.uso_acessos.areas end,
      atualizado_em = now();
  end loop;
  insert into public.uso_presenca (user_id, visto_em, usando, area, aparelho)
  values (v_uid, now(), coalesce(p_usando, false), left(coalesce(p_area, ''), 30), v_ap)
  on conflict (user_id) do update set visto_em = now(), usando = excluded.usando, area = excluded.area, aparelho = excluded.aparelho;
  return true;
end $$;

-- painel de todas as contas: só administrador
create or replace function public.uso_painel() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_dom date; v_mes date;
begin
  if not privado.eh_admin() then raise exception 'sem acesso' using errcode = '42501'; end if;
  v_dom := v_hoje - extract(dow from v_hoje)::int; v_mes := date_trunc('month', v_hoje)::date;
  return jsonb_build_object('agora', now(), 'hoje', v_hoje,
    'desde', (select min(dia) from public.uso_acessos),
    'pessoas', coalesce((select jsonb_agg(to_jsonb(q) order by q.admin desc, q.criada_em) from (
      select u.id, u.email::text as email, u.created_at as criada_em, u.last_sign_in_at as ultimo_login,
        coalesce(nullif(trim((select case when c.valor is json object then c.valor::jsonb #>> '{p,nome}' end from public.configuracoes c where c.user_id = u.id and c.chave = 'GR_PERFIL_JSON')), ''),
                 (select k.nome from privado.convites k where k.usuario_id = u.id limit 1), split_part(u.email::text, '@', 1)) as nome,
        exists (select 1 from privado.administradores a where a.user_id = u.id) as admin,
        (select count(*) from auth.sessions s where s.user_id = u.id and (s.not_after is null or s.not_after > now())
           and coalesce(s.refreshed_at at time zone 'utc', s.updated_at, s.created_at) > now() - interval '7 days')::int as logins_ativos,
        (select max(y.atualizado_em) from public.sync_estado y where y.user_id = u.id and y.dispositivo <> 'espelho-cartoes') as ultima_gravacao,
        p.visto_em, coalesce(p.usando, false) as usando, coalesce(p.area, '') as area, coalesce(p.aparelho, '') as aparelho, p.ciente_em,
        t.hoje, t.semana, t.mes, t.total, t.dias_mes
      from auth.users u
      left join public.uso_presenca p on p.user_id = u.id
      cross join lateral (select
          coalesce(sum(a.segundos) filter (where a.dia = v_hoje), 0)::int as hoje,
          coalesce(sum(a.segundos) filter (where a.dia between v_dom and v_hoje), 0)::int as semana,
          coalesce(sum(a.segundos) filter (where a.dia between v_mes and v_hoje), 0)::int as mes,
          coalesce(sum(a.segundos), 0)::int as total,
          count(distinct a.dia) filter (where a.dia between v_mes and v_hoje and a.segundos >= 60)::int as dias_mes
        from public.uso_acessos a where a.user_id = u.id) t
    ) q), '[]'::jsonb),
    'convites', coalesce((select jsonb_agg(jsonb_build_object('nome', k.nome, 'email', k.email, 'criado_em', k.criado_em)) from privado.convites k where k.usuario_id is null), '[]'::jsonb));
end $$;

-- detalhe de uma conta: a própria pessoa vê o dela; o administrador vê qualquer uma
create or replace function public.uso_pessoa(p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid := coalesce(p_id, auth.uid()); v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if auth.uid() is null or (v_id <> auth.uid() and not privado.eh_admin()) then raise exception 'sem acesso' using errcode = '42501'; end if;
  return jsonb_build_object('id', v_id, 'hoje', v_hoje,
    'total', (select coalesce(sum(segundos), 0) from public.uso_acessos where user_id = v_id),
    'dias', coalesce((select jsonb_object_agg(d.dia, d.s) from (select dia, sum(segundos)::int s from public.uso_acessos where user_id = v_id and dia > v_hoje - 62 group by dia) d), '{}'::jsonb),
    'areas', coalesce((select jsonb_object_agg(z.k, z.s) from (select e.key k, sum((e.value #>> '{}')::numeric)::int s from public.uso_acessos a, jsonb_each(a.areas) e
        where a.user_id = v_id and a.dia > v_hoje - 28 and jsonb_typeof(e.value) = 'number' group by e.key) z), '{}'::jsonb),
    'acessos', coalesce((select jsonb_agg(to_jsonb(x)) from (select dia, inicio, fim, segundos, areas, aparelho from public.uso_acessos where user_id = v_id and segundos >= 10 order by inicio desc limit 120) x), '[]'::jsonb));
end $$;

revoke all on function public.uso_situacao(), public.uso_ciente(), public.uso_registrar(jsonb, boolean, text, text), public.uso_painel(), public.uso_pessoa(uuid) from public, anon;
grant execute on function public.uso_situacao(), public.uso_ciente(), public.uso_registrar(jsonb, boolean, text, text), public.uso_painel(), public.uso_pessoa(uuid) to authenticated;
