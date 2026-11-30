-- 2026-11-30: só 3 tipos de cartão (PDF_BASE, CADERNO_ERROS, DECOREBA)
-- Backup prévio dos excluídos: public.bkp_flashcards_selecao_omissao_20261130 (85 linhas)
create table if not exists public.bkp_flashcards_selecao_omissao_20261130 as
  select * from public.flashcards where tipo in ('SELECAO','OMISSAO','ASSOCIACAO','LEI_SECA');
alter table public.bkp_flashcards_selecao_omissao_20261130 enable row level security;
delete from public.flashcards where tipo in ('SELECAO','OMISSAO','ASSOCIACAO','LEI_SECA');
update public.flashcards set tags = regexp_replace(tags, '(,\s*)?(mod-associacao|mod-selecao|mod-omissao|frente-associacao)\b', '', 'g')
  where tags ~ '(mod-associacao|mod-selecao|mod-omissao|frente-associacao)';
alter table public.flashcards drop constraint if exists flashcards_tipo_permitido_chk;
alter table public.flashcards add constraint flashcards_tipo_permitido_chk
  check (tipo in ('PDF_BASE','CADERNO_ERROS','DECOREBA'));
