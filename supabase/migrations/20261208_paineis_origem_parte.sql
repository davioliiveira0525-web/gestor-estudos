-- =====================================================================
-- Painel de Ideias (08/12/2026, revisão da lógica)
-- origem: revisao = uma das revisões do dia da parte de Questões
--         leitura = folha da parte já lida da matéria do dia
--         livre   = revisão fora da programação (não mexe no cronograma)
-- parte / total_partes / id_meta: qual parte do PDF da meta do cronograma
-- =====================================================================
alter table public.paineis add column if not exists origem text not null default 'livre';
alter table public.paineis add column if not exists parte integer;
alter table public.paineis add column if not exists total_partes integer;
alter table public.paineis add column if not exists id_meta text not null default '';
comment on column public.paineis.origem is 'revisao (revisão do dia da parte de Questões) | leitura (parte já lida da matéria do dia) | livre (fora da programação)';
-- o rascunho de teste de 08/12 (1 ideia, sem correção) sai das contas (exclusão lógica, reversível)
update public.paineis set excluido = true where status = 'rascunho' and data_painel = '2026-12-08' and jsonb_array_length(coalesce(dados->'nos','[]'::jsonb)) <= 1;
