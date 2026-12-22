-- Revisão geral (22/12/2026)

-- 1) Paizão → Gestor em tempo real: o site já escutava estas tabelas, mas elas não estavam na publicação,
--    então o "Cronograma do dia" só mudava ao recarregar. O RLS continua valendo.
do $$
declare t text;
begin
  foreach t in array array['exec_tarefas','exec_sessoes'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- 2) Funções internas de gatilho não podem ser chamadas pela internet (os gatilhos continuam funcionando)
revoke execute on function public.tg_registrar_metas(), public.tg_trava_config(), public.tg_trava_despertar(), public.tg_validar_sequencia() from public, anon, authenticated;

-- 3) Caminho de busca fixo nas funções que não tinham
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('_paizao_msg_trava','aux_campo','aux_fix_fora_aspas','aux_set_campos','aux_siglas') loop
    execute format('alter function %s set search_path = public, pg_temp', f);
  end loop;
end $$;

-- 4) Cópias de segurança antigas saem da área pública e vão para o esquema "backup" (nada é apagado)
do $$
declare t text;
begin
  foreach t in array array['bkp_flashcards_servicos_publicos_20261208','bkp_flashcard_notas_servicos_publicos_20261208',
                           'cronograma_metas_bkp_20261209','cronograma_metas_bkp_20261209_s06m01','cronograma_metas_bkp_20261210'] loop
    if to_regclass('public.' || t) is not null then execute format('alter table public.%I set schema backup', t); end if;
  end loop;
end $$;
