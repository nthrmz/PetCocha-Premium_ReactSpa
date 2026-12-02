alter table public.products
  add column if not exists stage text check (stage in ('Cachorro', 'Adulto', 'Senior')),
  add column if not exists brand text,
  add column if not exists presentation text,
  add column if not exists variants text;

comment on column public.products.stage is 'Etapa de vida indicada en el envase; NULL significa que aún no está verificada.';
