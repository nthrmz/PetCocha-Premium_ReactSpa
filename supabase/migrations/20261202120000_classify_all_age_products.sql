alter table public.products
  add column if not exists life_stages text[];

alter table public.products
  add constraint products_life_stages_allowed
  check (life_stages is null or life_stages <@ array['Cachorro', 'Adulto', 'Senior']::text[]);

-- Non-food catalog items are suitable across life stages; food remains unclassified
-- until its packaging confirms the appropriate stage.
update public.products
set life_stages = array['Cachorro', 'Adulto', 'Senior']::text[]
where category <> 'Alimentos' and life_stages is null;

comment on column public.products.life_stages is 'Etapas para las que aplica el producto; NULL indica que requiere verificacion del envase.';
