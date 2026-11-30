-- Digital Heroes schema starter. Review before applying in a fresh Supabase project.
create extension if not exists pgcrypto;
create type public.user_role as enum ('customer','admin');
create type public.order_status as enum ('quote','order','artwork','proof','production','completed','cancelled');
create type public.proof_status as enum ('pending','changes_requested','approved');

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text,
 role public.user_role not null default 'customer',
 created_at timestamptz not null default now()
);
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into public.profiles(id,full_name) values(new.id, coalesce(new.raw_user_meta_data->>'full_name','')); return new; end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

create table public.product_divisions (
 id uuid primary key default gen_random_uuid(), slug text unique not null, name text not null,
 active boolean not null default true, sort_order int not null default 0
);
create table public.products (
 id uuid primary key default gen_random_uuid(), division_id uuid references public.product_divisions(id),
 slug text unique not null, name text not null, description text, base_price numeric(12,2) not null default 0,
 active boolean not null default true, configuration jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create table public.orders (
 id uuid primary key default gen_random_uuid(), order_number bigint generated always as identity unique,
 customer_id uuid not null references public.profiles(id), product_id uuid references public.products(id),
 status public.order_status not null default 'quote', configuration jsonb not null default '{}'::jsonb,
 subtotal numeric(12,2) not null default 0, tax_amount numeric(12,2) not null default 0, total numeric(12,2) not null default 0,
 currency text not null default 'INR', payment_status text not null default 'unpaid', payment_reference text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.artworks (
 id uuid primary key default gen_random_uuid(), order_id uuid references public.orders(id) on delete cascade,
 customer_id uuid not null references public.profiles(id), source_type text not null check(source_type in ('editor','upload')),
 storage_path text, editor_data jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create table public.proofs (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
 artwork_id uuid references public.artworks(id), version int not null, status public.proof_status not null default 'pending',
 customer_note text, approved_by uuid references public.profiles(id), approved_at timestamptz, created_at timestamptz not null default now(), unique(order_id,version)
);
create table public.order_events (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
 actor_id uuid references public.profiles(id), event_type text not null, details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create table public.notifications (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 title text not null, body text not null, order_id uuid references public.orders(id) on delete set null,
 read_at timestamptz, created_at timestamptz not null default now()
);

-- Role helper avoids repeating the admin profile lookup in policies.
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin'); $$;
-- RLS: customers only see their records; admins may manage operational data.
 alter table public.profiles enable row level security;
 alter table public.product_divisions enable row level security;
 alter table public.products enable row level security;
 alter table public.orders enable row level security;
 alter table public.artworks enable row level security;
 alter table public.proofs enable row level security;
 alter table public.order_events enable row level security;
 alter table public.notifications enable row level security;
create policy "profile read self or admin" on public.profiles for select using(id=auth.uid() or public.is_admin());
create policy "profile update self" on public.profiles for update using(id=auth.uid());
create policy "active divisions public read" on public.product_divisions for select using(active or public.is_admin());
create policy "active products public read" on public.products for select using(active or public.is_admin());
create policy "customer orders read" on public.orders for select using(customer_id=auth.uid() or public.is_admin());
create policy "customer order insert" on public.orders for insert with check(customer_id=auth.uid());
create policy "admin orders update" on public.orders for update using(public.is_admin()) with check(public.is_admin());
create policy "customer artwork read" on public.artworks for select using(customer_id=auth.uid() or public.is_admin());
create policy "customer artwork insert" on public.artworks for insert with check(customer_id=auth.uid());
create policy "customer proofs read" on public.proofs for select using(exists(select 1 from public.orders o where o.id=order_id and (o.customer_id=auth.uid() or public.is_admin())));
create policy "admin proofs manage" on public.proofs for all using(public.is_admin()) with check(public.is_admin());
create policy "customer order events read" on public.order_events for select using(exists(select 1 from public.orders o where o.id=order_id and (o.customer_id=auth.uid() or public.is_admin())));
create policy "admin events insert" on public.order_events for insert with check(public.is_admin());
create policy "notifications own read" on public.notifications for select using(user_id=auth.uid() or public.is_admin());
create policy "notifications own update" on public.notifications for update using(user_id=auth.uid());

insert into public.product_divisions(slug,name,sort_order) values
 ('labels-stickers','Labels & Stickers',1),('race-event-numbers','Race & Event Numbers',2),('mtb-boards','MTB Boards',3),('stamps','Stamps',4),('trophies','Trophies',5),('laser-cut-work','Laser-cut Work',6)
 on conflict(slug) do nothing;
-- Prevent customers from elevating their own role via profile updates.
create or replace function public.prevent_role_escalation() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.role is distinct from old.role and not public.is_admin() then raise exception 'Role changes require an administrator'; end if;
 return new;
end; $$;
create trigger protect_profile_role before update on public.profiles for each row execute procedure public.prevent_role_escalation();
create policy "admin notifications insert" on public.notifications for insert with check(public.is_admin());
insert into public.products(division_id,slug,name,description,base_price,configuration)
select d.id,'custom-stickers','Custom Stickers','Custom dimensions, materials and quantities',0,
 '{"widthCm":{"min":1,"max":100},"heightCm":{"min":1,"max":100},"materials":["paper","vinyl"],"quantityMin":50}'::jsonb
from public.product_divisions d where d.slug='labels-stickers'
on conflict(slug) do nothing;
