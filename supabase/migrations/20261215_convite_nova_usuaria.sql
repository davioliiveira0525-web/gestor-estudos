-- =====================================================================
-- Entrada de nova usuária por convite (15/12/2026)
--
-- Quem tem convite (e-mail cadastrado em privado.convites) recebe, no exato
-- momento em que cria a conta no site, uma cópia do ambiente de estudos da conta
-- de origem com TODO o desempenho zerado:
--   copia : matérias, tópicos, cartões (conteúdo), cronograma de 50 semanas,
--           configurações de estudo, links do TEC, Bizuário em pontos
--   zera  : questões/acertos/erros dos tópicos, ciclo e histórico dos cartões,
--           metas do cronograma (todas pendentes, começa na Semana 1)
--   não copia: sessões, revisões, telemetria, notas/marcações dos cartões,
--           leitor de PDF, Folha em Branco, Paizão, chaves de IA.
-- Nada é alterado na conta de origem.
-- A tabela fica no esquema "privado" (fora da API do site).
-- =====================================================================

create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;

create table if not exists privado.convites (
  email        text primary key,
  nome         text not null,
  origem_user  uuid not null references auth.users(id) on delete cascade,
  criado_em    timestamptz not null default now(),
  usado_em     timestamptz,
  usuario_id   uuid,
  resultado    jsonb
);
revoke all on privado.convites from public, anon, authenticated;

create or replace function privado.provisionar_conta(p_destino uuid, p_origem uuid, p_nome text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje  text := to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD');
  v_agora bigint := (extract(epoch from now()) * 1000)::bigint;
  v_ciclo_origem jsonb;
  v_pausa_origem jsonb;
  v_pausa_top jsonb;
  v_ciclo jsonb;
  v_prefs jsonb;
  v_res jsonb := '{}'::jsonb;
  v_n bigint;
begin
  if p_destino is null or p_origem is null or p_destino = p_origem then
    raise exception 'destino/origem inválidos';
  end if;
  /* proteção: nunca sobrescreve uma conta que já tem estudo registrado */
  if exists (select 1 from public.sessoes where user_id = p_destino)
     or exists (select 1 from public.revisoes where user_id = p_destino) then
    raise exception 'a conta de destino já tem histórico de estudo; nada foi feito';
  end if;

  /* limpa o que o site possa ter criado sozinho num primeiro acesso (modelo padrão) */
  delete from public.flashcards       where user_id = p_destino;
  delete from public.bizuario_pontos  where user_id = p_destino;
  delete from public.topicos          where user_id = p_destino;
  delete from public.materias         where user_id = p_destino;
  delete from public.cronograma_metas where user_id = p_destino;
  delete from public.configuracoes    where user_id = p_destino;

  /* 1) matérias */
  insert into public.materias (id, ordem, nome, estudo_diario, freq_semanal, min_questoes, status, data_cadastro, user_id)
  select id, ordem, nome, estudo_diario, freq_semanal, min_questoes, status, v_hoje, p_destino
  from public.materias where user_id = p_origem;
  get diagnostics v_n = row_count; v_res := v_res || jsonb_build_object('materias', v_n);

  /* 2) tópicos — estrutura e tamanho do banco do TEC; desempenho zerado.
        Tópicos de conteúdo começam pausados ("ainda não estudado na trilha") e são
        reativados pelo próprio site à medida que as metas do cronograma são estudadas. */
  insert into public.topicos (id, id_materia, materia, topico, status, rodada_atual, total_banco, resolvidas_rodada, restantes_rodada,
    acertos_total, erros_total, aproveitamento, conclusao_banco, prioridade_calculada, situacao, motivo_prioridade, modo_banco,
    ultima_data, ultima_obs, bloco, user_id)
  select id, id_materia, materia, topico,
    case when id_materia = 'MAT_LEI_SECA' then status else 'Inativo' end,
    1, coalesce(total_banco, 0), 0, coalesce(total_banco, 0),
    0, 0, 0, 0, 'Prioridade 1 (Máxima - 0 Questões)', 'Primeira Bateria Pendente',
    '0 questões respondidas -> Prioridade máxima para realização da 1ª bateria.', coalesce(modo_banco, 'Agregado'),
    '', '', '1ª Bateria Pós-Teoria', p_destino
  from public.topicos where user_id = p_origem;
  get diagnostics v_n = row_count; v_res := v_res || jsonb_build_object('topicos', v_n);

  /* 3) cartões — conteúdo intacto; progresso de cartão novo */
  insert into public.flashcards (id, id_materia, id_topico, frente, verso, tags, etapa, intervalo_dias, fator_facilidade,
    data_proxima_revisao, ultima_avaliacao, status, criado_em, tipo, opcoes, is_novo, total_erros, total_revisoes, user_id)
  select id, id_materia, id_topico, frente, verso, tags, 1, 1, 2.50,
    v_hoje, null, status, criado_em, tipo, coalesce(opcoes, '[]'::jsonb), true, 0, 0, p_destino
  from public.flashcards where user_id = p_origem;
  get diagnostics v_n = row_count; v_res := v_res || jsonb_build_object('flashcards', v_n);

  /* 4) cronograma — todas as metas pendentes, sem datas (o site planeja a partir do 1º acesso) */
  insert into public.cronograma_metas (id, numero_semana, numero_meta, parte_meta, total_partes, materia, topico,
    detalhes_doutrina, detalhes_lei_seca, detalhes_sumulas, status, data_planejada, data_conclusao, ordem_global, user_id)
  select m.id, m.numero_semana, m.numero_meta, m.parte_meta, m.total_partes, m.materia, m.topico,
    case when m.detalhes_doutrina like '{%' then (
      select ((j - 'integradoRevisao') || jsonb_build_object(
        'integradoRevisao', false,
        'subtopicos', coalesce((
          select jsonb_agg((s - 'historicoConclusao') || jsonb_build_object(
                   'concluido', false, 'dataConclusao', '',
                   'partesStatus', coalesce((select jsonb_agg('{"concluida": false, "data": ""}'::jsonb)
                                             from jsonb_array_elements(coalesce(s->'partesStatus', '[]'::jsonb))), '[]'::jsonb))
                 order by o)
          from jsonb_array_elements(coalesce(j->'subtopicos', '[]'::jsonb)) with ordinality x(s, o)), '[]'::jsonb),
        'detalhesPartes', coalesce((
          select jsonb_agg(p || jsonb_build_object('concluida', false, 'dataConclusaoParte', '', 'dataInicio', '',
                                                   'dataPlanejada', '', 'dataPrevistaParte', '') order by o)
          from jsonb_array_elements(coalesce(j->'detalhesPartes', '[]'::jsonb)) with ordinality y(p, o)), '[]'::jsonb)
      ))::text
      from (select m.detalhes_doutrina::jsonb as j) z)
    else m.detalhes_doutrina end,
    m.detalhes_lei_seca, m.detalhes_sumulas, 'Pendente', '', '', m.ordem_global, p_destino
  from public.cronograma_metas m where m.user_id = p_origem;
  get diagnostics v_n = row_count; v_res := v_res || jsonb_build_object('cronograma_metas', v_n);

  /* 5) Bizuário em pontos (conteúdo) */
  insert into public.bizuario_pontos (id, user_id, id_topico, materia, topico, capitulo, ordem, titulo, conteudo, origem, ativo, criado_em, atualizado_em)
  select gen_random_uuid(), p_destino, id_topico, materia, topico, capitulo, ordem, titulo, conteudo, origem, ativo, now(), now()
  from public.bizuario_pontos where user_id = p_origem;
  get diagnostics v_n = row_count; v_res := v_res || jsonb_build_object('bizuario_pontos', v_n);

  /* 6) configurações de estudo + links do TEC */
  insert into public.configuracoes (chave, valor, descricao, user_id)
  select chave, valor, descricao, p_destino from public.configuracoes
  where user_id = p_origem and chave in ('Amostra_Minima', 'Dias_Estudo', 'Gerar_Revisao_Automatica', 'Intervalo_Reforco_Abaixo_Meta',
    'Intervalos_Revisao', 'Max_Revisoes_Dia', 'Max_Topicos_Dia', 'Meta_Aproveitamento', 'Meta_Diaria_Questoes',
    'Metodo_Organizacao_Cartoes', 'Min_Questoes_Materia', 'Recomendar_Acima_Meta', 'Regra_Atraso_Revisao', 'Regra_Sem_Ineditas',
    'GR_TEC_LINKS_JSON');
  insert into public.configuracoes (chave, valor, user_id) values
    ('Data_Inicio_Ciclo', v_hoje, p_destino),
    ('Antecipados_Hoje', '[]', p_destino),
    ('GR_PERFIL_JSON', jsonb_build_object(
        '_ts', jsonb_build_object('p', jsonb_build_object('nome', v_agora, 'plataforma', v_agora, 'ambiente', v_agora)),
        'p', jsonb_build_object('nome', p_nome, 'plataforma', '', 'ambiente', 'Delegado'))::text, p_destino);

  /* preferências de uso dos cartões (sem as velocidades/medições pessoais) */
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into v_prefs
  from public.configuracoes c, jsonb_each((c.valor::jsonb)->'v') e(k, v)
  where c.user_id = p_origem and c.chave = 'GR_PREFS_JSON'
    and k in ('GR_FC_QTD_BLOCOS', 'GR_DEC_QTD_BLOCOS', 'GR_FC_SPEED_GLOBAL', 'GR_DEC_LIMITE_DIARIO');
  insert into public.configuracoes (chave, valor, user_id) values ('GR_PREFS_JSON', jsonb_build_object(
    '_ts', jsonb_build_object('v', (select coalesce(jsonb_object_agg(k, v_agora), '{}'::jsonb) from jsonb_object_keys(v_prefs) k)),
    'v', v_prefs)::text, p_destino);

  /* 7) ciclo dos cartões: só a organização da trilha (nada de progresso).
        "fixos" vazio de propósito: a bateria fixada de 06/11 é exclusiva da conta de origem. */
  select valor::jsonb into v_ciclo_origem from public.configuracoes where user_id = p_origem and chave = 'GR_FCX_CICLO_JSON';
  v_ciclo_origem := coalesce(v_ciclo_origem, '{}'::jsonb);
  v_pausa_origem := coalesce(v_ciclo_origem->'pausa'->'topicos', '{}'::jsonb);
  select coalesce(jsonb_object_agg(t.id, jsonb_build_object(
           't', v_agora, 'nome', t.topico, 'materia', t.materia,
           'motivo', coalesce(v_pausa_origem->t.id->>'motivo', 'ainda não estudado na trilha'))), '{}'::jsonb)
    into v_pausa_top
  from public.topicos t where t.user_id = p_destino and t.id_materia <> 'MAT_LEI_SECA';
  v_ciclo := jsonb_build_object(
    't', v_agora,
    'blocos', '{}'::jsonb, 'comp', '{}'::jsonb, 'dec', '{}'::jsonb, 'mapa', '{}'::jsonb,
    'mapaT', coalesce(v_ciclo_origem->'mapaT', '{}'::jsonb),
    'inicio', '{}'::jsonb, 'plano', '{}'::jsonb, 'estudo', '{}'::jsonb, 'recon', '{}'::jsonb, 'rev', '{}'::jsonb,
    'pausa', jsonb_build_object('t', v_agora, 'metas', coalesce(v_ciclo_origem->'pausa'->'metas', '{}'::jsonb), 'topicos', v_pausa_top, 'materias', '{}'::jsonb),
    'trilha', jsonb_build_object('t', v_agora, 'ativo', true, 'recusou', false),
    'canon', coalesce(v_ciclo_origem->'canon', '{}'::jsonb),
    'mig', coalesce(v_ciclo_origem->'mig', '{}'::jsonb),
    'agGap', coalesce(v_ciclo_origem->'agGap', '10'::jsonb),
    'fixos', '{}'::jsonb,
    '_ts', jsonb_build_object(
      'trilha', jsonb_build_object('t', v_agora, 'ativo', v_agora, 'recusou', v_agora),
      'pausa',  jsonb_build_object('t', v_agora, 'metas', v_agora, 'topicos', v_agora, 'materias', v_agora))
  );
  insert into public.configuracoes (chave, valor, user_id) values ('GR_FCX_CICLO_JSON', v_ciclo::text, p_destino);

  select count(*) into v_n from public.configuracoes where user_id = p_destino;
  v_res := v_res || jsonb_build_object('configuracoes', v_n, 'pausados', (select count(*) from jsonb_object_keys(v_pausa_top)));
  return jsonb_build_object('ok', true, 'copiado', v_res);
end $$;
revoke all on function privado.provisionar_conta(uuid, uuid, text) from public, anon, authenticated;

/* dispara no cadastro: só quem tem convite; nunca impede a criação da conta */
create or replace function privado.ao_criar_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_c privado.convites%rowtype; v_r jsonb;
begin
  select * into v_c from privado.convites where lower(email) = lower(new.email) and usado_em is null;
  if not found then return new; end if;
  begin
    v_r := privado.provisionar_conta(new.id, v_c.origem_user, v_c.nome);
  exception when others then
    v_r := jsonb_build_object('ok', false, 'erro', sqlerrm);
  end;
  update privado.convites set usado_em = now(), usuario_id = new.id, resultado = v_r where email = v_c.email;
  return new;
end $$;
revoke all on function privado.ao_criar_usuario() from public, anon, authenticated;
grant usage on schema privado to supabase_auth_admin;
grant execute on function privado.ao_criar_usuario() to supabase_auth_admin;

drop trigger if exists tg_convite_nova_conta on auth.users;
create trigger tg_convite_nova_conta after insert on auth.users
  for each row execute function privado.ao_criar_usuario();
