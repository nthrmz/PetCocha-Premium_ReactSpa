alter table public.products
  add column if not exists stage text,
  add column if not exists life_stages text[];

-- Names identify these two products unambiguously.
update public.products
set stage = 'Adulto', life_stages = array['Adulto']::text[]
where id = 1 and category = 'Alimentos' and animal = 'Gatos';

update public.products
set stage = 'Cachorro', life_stages = array['Cachorro']::text[]
where id = 2 and category = 'Alimentos' and animal = 'Gatos';

-- No life stage is specified for these six cat foods; mark them for all stages
-- as requested, rather than infer an adult or kitten formula from the brand.
update public.products
set stage = null,
    life_stages = array['Cachorro', 'Adulto', 'Senior']::text[]
where id in (7, 13, 14, 21, 22, 25)
  and category = 'Alimentos'
  and animal = 'Gatos';
