-- Run this in your Supabase SQL Editor

-- Books table
create table books (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  title text not null,
  author text,
  created_at timestamptz default now()
);

-- Quotes table
create table quotes (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  book_id uuid references books(id) on delete cascade not null,
  text text not null,
  page_number integer,
  source text default 'manual', -- 'manual', 'upload', 'ai'
  created_at timestamptz default now()
);

-- User settings table
create table user_settings (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null unique,
  frequency text default 'daily', -- 'daily', 'weekly', 'monthly'
  delivery_email text,
  language text default 'en',
  paused boolean default false,
  last_sent_at timestamptz,
  created_at timestamptz default now()
);

-- Enable Row Level Security
alter table books enable row level security;
alter table quotes enable row level security;
alter table user_settings enable row level security;

-- RLS Policies: users can only see their own data
create policy "Users can manage their own books"
  on books for all using (auth.uid() = user_id);

create policy "Users can manage their own quotes"
  on quotes for all using (auth.uid() = user_id);

create policy "Users can manage their own settings"
  on user_settings for all using (auth.uid() = user_id);

-- Migrations: run these if the table already exists
alter table user_settings add column if not exists paused boolean default false;
alter table user_settings add column if not exists quote_count integer default 4;
alter table user_settings add column if not exists delivery_hour integer default 9;
alter table user_settings add column if not exists recent_quote_texts text[] default '{}';
alter table user_settings add column if not exists prepared_email_html text;
alter table user_settings add column if not exists prepared_quote_texts text[] default '{}';
alter table user_settings add column if not exists recent_personal_quote_texts text[] default '{}';
alter table user_settings add column if not exists prepared_personal_quote_texts text[] default '{}';
alter table quotes add column if not exists last_sent_at timestamptz;
-- null: not looked up yet, '': no cover found
alter table books add column if not exists cover_url text;

-- Automatic Google Play Books import
create table if not exists play_books_connections (
  user_id uuid references auth.users(id) on delete cascade primary key,
  folder_id text not null unique,
  folder_name text,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz default now()
);

-- When each notes document was last read, to skip the ones that haven't changed
create table if not exists play_books_files (
  user_id uuid references auth.users(id) on delete cascade not null,
  file_id text not null,
  modified_time timestamptz not null,
  primary key (user_id, file_id)
);

-- Every highlight seen so far, so none is imported twice or comes back after
-- it is deleted. Those with status 'review' wait for the user to check them.
create table if not exists play_books_items (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  file_id text not null,
  book_id uuid references books(id) on delete set null,
  item_key text not null,
  status text not null check (status in ('imported', 'review', 'dismissed')),
  reason text, -- 'unsure', 'short', 'cut', 'spacing', 'similar'
  text text,
  page_number integer,
  created_at timestamptz default now(),
  unique (user_id, file_id, item_key)
);

alter table play_books_connections enable row level security;
alter table play_books_files enable row level security;
alter table play_books_items enable row level security;

-- Only the server connects a folder, after checking that it was shared.
create policy "Users can see their own Play Books connection"
  on play_books_connections for select using (auth.uid() = user_id);
create policy "Users can remove their own Play Books connection"
  on play_books_connections for delete using (auth.uid() = user_id);

create policy "Users can see their own Play Books items"
  on play_books_items for select using (auth.uid() = user_id);
create policy "Users can update their own Play Books items"
  on play_books_items for update using (auth.uid() = user_id);
