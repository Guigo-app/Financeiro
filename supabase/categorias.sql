-- Categorias nas Contas divididas (rode uma vez no SQL Editor do Supabase)
alter table shared_expenses add column if not exists categoria text;
alter table grupos add column if not exists categorias jsonb default '[]'::jsonb;
alter table shared_expenses add column if not exists criado_por text; -- quem lançou (carinha no gasto)
