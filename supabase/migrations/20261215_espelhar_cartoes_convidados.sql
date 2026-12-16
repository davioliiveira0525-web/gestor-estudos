-- =====================================================================
-- Espelhamento dos cartões para as contas convidadas (15/12/2026)
--
-- Todo cartão que a conta de origem criar, editar ou apagar é replicado,
-- na mesma hora, para as contas que entraram por convite (privado.convites).
--   - criar  : o cartão chega como NOVO para a convidada (progresso dela do zero)
--   - editar : só o conteúdo muda (frente, verso, tags, tipo, opções, tópico,
--              matéria, status); etapa, revisões, erros, datas = continuam os dela
--   - apagar : o cartão sai também da conta convidada
-- Mudanças de progresso da origem (Errei/Dominado etc.) NÃO são replicadas.
-- Se o cartão for de um tópico/matéria que a convidada ainda não tem, o tópico é
-- criado zerado e pausado ("ainda não estudado na trilha"), liberado pelo site
-- quando ela estudar a meta correspondente.
-- =====================================================================

alter table privado.convites add column if not exists espelhar_cartoes boolean not null default true;

/* garante matéria e tópico na conta de destino (cópia zerada da origem) */
create or replace function privado.garantir_topico_destino(p_destino uuid, p_origem uuid, p_id_materia text, p_id_topico text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_t public.topicos%rowtype; v_agora bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  if p_id_materia is not null and not exists (select 1 from public.materias where user_id = p_destino and id = p_id_materia) then
    insert into public.materias (id, ordem, nome, estudo_diario, freq_semanal, min_questoes, status, data_cadastro, user_id)
    select id, ordem, nome, estudo_diario, freq_semanal, min_questoes, status,
           to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD'), p_destino
    from public.materias where user_id = p_origem and id = p_id_materia
    on conflict do nothing;
  end if;
  if p_id_topico is null or exists (select 1 from public.topicos where user_id = p_destino and id = p_id_topico) then return; end if;
  select * into v_t from public.topicos where user_id = p_origem and id = p_id_topico;
  if not found then return; end if;
  if not exists (select 1 from public.materias where user_id = p_destino and id = v_t.id_materia) then
    perform privado.garantir_topico_destino(p_destino, p_origem, v_t.id_materia, null);
  end if;
  insert into public.topicos (id, id_materia, materia, topico, status, rodada_atual, total_banco, resolvidas_rodada, restantes_rodada,
    acertos_total, erros_total, aproveitamento, conclusao_banco, prioridade_calculada, situacao, motivo_prioridade, modo_banco,
    ultima_data, ultima_obs, bloco, user_id)
  values (v_t.id, v_t.id_materia, v_t.materia, v_t.topico,
    case when v_t.id_materia = 'MAT_LEI_SECA' then v_t.status else 'Inativo' end,
    1, coalesce(v_t.total_banco, 0), 0, coalesce(v_t.total_banco, 0), 0, 0, 0, 0,
    'Prioridade 1 (Máxima - 0 Questões)', 'Primeira Bateria Pendente',
    '0 questões respondidas -> Prioridade máxima para realização da 1ª bateria.', coalesce(v_t.modo_banco, 'Agregado'),
    '', '', '1ª Bateria Pós-Teoria', p_destino)
  on conflict do nothing;
  if v_t.id_materia <> 'MAT_LEI_SECA' then
    /* registra a pausa na trilha da convidada (o site reativa ao estudar a meta) */
    update public.configuracoes c
       set valor = jsonb_set(jsonb_set(c.valor::jsonb,
                     array['pausa', 'topicos', v_t.id],
                     jsonb_build_object('t', v_agora, 'nome', v_t.topico, 'materia', v_t.materia, 'motivo', 'ainda não estudado na trilha'), true),
                     array['_ts', 'pausa', 'topicos'], to_jsonb(v_agora), true)::text,
           versao = c.versao + 1, atualizado_em = now()
     where c.user_id = p_destino and c.chave = 'GR_FCX_CICLO_JSON'
       and (c.valor::jsonb) ? 'pausa' and (c.valor::jsonb -> '_ts') ? 'pausa';
  end if;
end $$;
revoke all on function privado.garantir_topico_destino(uuid, uuid, text, text) from public, anon, authenticated;

create or replace function privado.espelhar_flashcard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dono uuid := coalesce(new.user_id, old.user_id);
  v_dest uuid;
  v_sub text; v_claims text;
  v_hoje text := to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD');
begin
  if v_dono is null or not exists (select 1 from privado.convites where origem_user = v_dono and usuario_id is not null and espelhar_cartoes) then
    return null;
  end if;
  if tg_op = 'UPDATE' and (new.frente, new.verso, new.tags, new.tipo, new.opcoes, new.id_topico, new.id_materia, new.status, new.id)
                       is not distinct from (old.frente, old.verso, old.tags, old.tipo, old.opcoes, old.id_topico, old.id_materia, old.status, old.id) then
    return null; /* só progresso mudou: não replica */
  end if;

  /* grava em nome da convidada: neutraliza o "dono = usuário logado" só durante a cópia */
  v_sub := current_setting('request.jwt.claim.sub', true);
  v_claims := current_setting('request.jwt.claims', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  begin
    for v_dest in select usuario_id from privado.convites where origem_user = v_dono and usuario_id is not null and espelhar_cartoes loop
      if tg_op = 'DELETE' then
        delete from public.flashcards where user_id = v_dest and id = old.id;
      else
        if tg_op = 'UPDATE' and new.id is distinct from old.id then
          delete from public.flashcards where user_id = v_dest and id = old.id;
        end if;
        perform privado.garantir_topico_destino(v_dest, v_dono, new.id_materia, new.id_topico);
        insert into public.flashcards (id, id_materia, id_topico, frente, verso, tags, etapa, intervalo_dias, fator_facilidade,
          data_proxima_revisao, ultima_avaliacao, status, criado_em, tipo, opcoes, is_novo, total_erros, total_revisoes, user_id)
        values (new.id, new.id_materia, new.id_topico, new.frente, new.verso, new.tags, 1, 1, 2.50,
          v_hoje, null, new.status, coalesce(new.criado_em, now()), new.tipo, coalesce(new.opcoes, '[]'::jsonb), true, 0, 0, v_dest)
        on conflict (user_id, id) do update set
          id_materia = excluded.id_materia, id_topico = excluded.id_topico, frente = excluded.frente, verso = excluded.verso,
          tags = excluded.tags, status = excluded.status, tipo = excluded.tipo, opcoes = excluded.opcoes;
      end if;
      /* avisa os aparelhos da convidada para recarregarem os cartões */
      insert into public.sync_estado (user_id, dispositivo, versao, atualizado_em)
      values (v_dest, 'espelho-cartoes', 1, now())
      on conflict (user_id, dispositivo) do update set versao = public.sync_estado.versao + 1, atualizado_em = now();
    end loop;
  exception when others then
    perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    raise warning 'espelhar_flashcard: %', sqlerrm; /* nunca bloqueia a gravação do dono */
    return null;
  end;
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  return null;
end $$;
revoke all on function privado.espelhar_flashcard() from public, anon, authenticated;

drop trigger if exists tg_espelhar_convidados on public.flashcards;
create trigger tg_espelhar_convidados after insert or update or delete on public.flashcards
  for each row execute function privado.espelhar_flashcard();
