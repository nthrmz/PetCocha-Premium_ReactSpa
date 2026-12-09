create table if not exists public.pedidos (
  order_number text primary key,
  created_at timestamptz not null default now(),
  customer_name text not null check (char_length(btrim(customer_name)) between 2 and 80),
  customer_phone text not null check (customer_phone ~ '^[67][0-9]{7}$'),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  total numeric(10, 2) not null check (total >= 0),
  status text not null default 'pendiente'
);

alter table public.pedidos enable row level security;

revoke all on table public.pedidos from public, anon, authenticated;
grant insert (order_number, customer_name, customer_phone, items, total)
  on table public.pedidos to anon, authenticated;
grant select, insert, update, delete on table public.pedidos to service_role;

create policy "Visitors can submit pending orders"
  on public.pedidos
  for insert
  to anon, authenticated
  with check (status = 'pendiente');
