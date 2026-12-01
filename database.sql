-- ============================================================================
-- Vistula Task Manager (Extended) - database schema
-- Run once in the Supabase SQL Editor of a NEW, separate demonstration project.
-- Relationship: categories (1) ---< tasks (many)
-- ============================================================================

-- 1. Parent table ------------------------------------------------------------
create table if not exists public.categories (
  id   bigint generated always as identity primary key,
  name text   not null check (length(btrim(name)) between 1 and 50)
);

-- Category names are unique, ignoring upper/lower case ("work" = "Work").
create unique index if not exists categories_name_unique
  on public.categories (lower(btrim(name)));

-- 2. Child table -------------------------------------------------------------
create table if not exists public.tasks (
  id          bigint  generated always as identity primary key,
  title       text    not null check (length(btrim(title)) between 1 and 200),
  description text,
  completed   boolean not null default false,
  category_id bigint  not null
              references public.categories (id)
              on update cascade
              on delete restrict   -- a category that still has tasks cannot be deleted
);

-- Foreign-key columns are not indexed automatically in PostgreSQL.
-- The index speeds up GET /tasks?category_id=eq.N and the category join.
create index if not exists tasks_category_id_idx on public.tasks (category_id);
create index if not exists tasks_completed_idx   on public.tasks (completed);

-- 3. Row Level Security ------------------------------------------------------
-- The browser uses only the public "anon" key, so RLS decides what it may do.
-- This is a demonstration database without user accounts, so anonymous users
-- get exactly the operations the application needs - and nothing more.
alter table public.categories enable row level security;
alter table public.tasks      enable row level security;

drop policy if exists "categories: anyone can read"   on public.categories;
drop policy if exists "categories: anyone can create" on public.categories;
drop policy if exists "categories: anyone can update" on public.categories;
drop policy if exists "categories: anyone can delete" on public.categories;
drop policy if exists "tasks: anyone can read"        on public.tasks;
drop policy if exists "tasks: anyone can create"      on public.tasks;
drop policy if exists "tasks: anyone can update"      on public.tasks;
drop policy if exists "tasks: anyone can delete"      on public.tasks;

create policy "categories: anyone can read"   on public.categories for select to anon using (true);
create policy "categories: anyone can create" on public.categories for insert to anon with check (true);
create policy "categories: anyone can update" on public.categories for update to anon using (true) with check (true);
create policy "categories: anyone can delete" on public.categories for delete to anon using (true);
-- (Deleting is still blocked by the foreign key while tasks use the category.)

create policy "tasks: anyone can read"   on public.tasks for select to anon using (true);
create policy "tasks: anyone can create" on public.tasks for insert to anon with check (true);
create policy "tasks: anyone can update" on public.tasks for update to anon using (true) with check (true);
create policy "tasks: anyone can delete" on public.tasks for delete to anon using (true);

grant usage on schema public to anon;
grant select, insert, update, delete  on public.categories to anon;
grant select, insert, update, delete  on public.tasks      to anon;
-- Identity columns need their sequences for INSERT to work.
grant usage, select on all sequences in schema public to anon;

-- 4. Sample data (fresh tables: ids start at 1) ------------------------------
insert into public.categories (name) values
  ('University'),   -- id 1
  ('Work'),         -- id 2
  ('Personal')      -- id 3
on conflict do nothing;

insert into public.tasks (title, description, completed, category_id) values
  ('Finish Operating Systems report', 'Weeks 1-4 tasks for the Security in OS course', false, 1),
  ('Prepare Team Project demo',       'Deploy to GitHub Pages and test the REST calls',  false, 1),
  ('Submit lab 3',                    null,                                              true,  1),
  ('Reply to client emails',          null,                                              false, 2),
  ('Book dentist appointment',        'Call before Friday',                              false, 3),
  ('Buy groceries',                   null,                                              true,  3);

-- 5. Useful checks -----------------------------------------------------------
-- select t.id, t.title, t.completed, c.name as category
--   from public.tasks t join public.categories c on c.id = t.category_id
--  order by t.id;
