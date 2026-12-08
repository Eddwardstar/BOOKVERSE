-- BOOKVERSE | esquema inicial seguro
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz default now()
);

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  google_books_id text unique,
  title text not null,
  author text,
  description text,
  cover_url text,
  genre text,
  age_rating text default 'Não informada',
  content_text text,
  rights_status text not null default 'metadata_only'
    check (rights_status in ('metadata_only','public_domain','licensed')),
  price numeric(10,2) not null default 0 check (price >= 0),
  is_free boolean not null default false,
  published boolean not null default false,
  created_at timestamptz default now()
);

create table if not exists public.friend_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  friend_label text not null,
  active boolean not null default true,
  created_at timestamptz default now()
);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete restrict,
  amount numeric(10,2) not null,
  status text not null default 'pending'
    check (status in ('pending','paid','cancelled','refunded')),
  provider_reference text unique,
  created_at timestamptz default now()
);

create table if not exists public.library_access (
  user_id uuid references auth.users(id) on delete cascade,
  book_id uuid references public.books(id) on delete cascade,
  access_type text not null check (access_type in ('purchase','friend','free')),
  created_at timestamptz default now(),
  primary key(user_id,book_id)
);

create table if not exists public.reading_progress (
  user_id uuid references auth.users(id) on delete cascade,
  book_id uuid references public.books(id) on delete cascade,
  reading_mode text not null default 'scroll' check(reading_mode in ('pages','scroll')),
  current_page integer not null default 1,
  scroll_position numeric not null default 0,
  updated_at timestamptz default now(),
  primary key(user_id,book_id)
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  insert into public.profiles(id,display_name)
  values(new.id,coalesce(new.raw_user_meta_data->>'display_name','Leitor'));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.friend_access enable row level security;
alter table public.purchases enable row level security;
alter table public.library_access enable row level security;
alter table public.reading_progress enable row level security;

create policy "public profiles own read" on public.profiles for select using(auth.uid()=id);
create policy "public profiles own update" on public.profiles for update using(auth.uid()=id) with check(auth.uid()=id);
create policy "published books metadata" on public.books for select using(published=true);
create policy "friend access own read" on public.friend_access for select using(auth.uid()=user_id);
create policy "purchases own read" on public.purchases for select using(auth.uid()=user_id);
create policy "library own read" on public.library_access for select using(auth.uid()=user_id);
create policy "progress own read" on public.reading_progress for select using(auth.uid()=user_id);
create policy "progress own insert" on public.reading_progress for insert with check(auth.uid()=user_id);
create policy "progress own update" on public.reading_progress for update using(auth.uid()=user_id) with check(auth.uid()=user_id);

-- A view retorna somente livros que o usuário pode ler.
-- Conteúdo integral não fica disponível na tabela pública books.
create or replace view public.library_books
with (security_invoker = true) as
select b.id,b.title,b.author,b.description,b.cover_url,b.genre,b.age_rating,b.content_text
from public.books b
join public.library_access a on a.book_id=b.id
where a.user_id=auth.uid()
  and b.rights_status in ('public_domain','licensed');

grant select on public.library_books to authenticated;

-- IMPORTANTE:
-- Não crie políticas INSERT/UPDATE para purchases ou library_access para usuários comuns.
-- Compras e concessões devem ser feitas somente por backend confiável (service role).
-- Insira os UUIDs autorizados em friend_access pelo painel/admin, nunca por formulário público.
