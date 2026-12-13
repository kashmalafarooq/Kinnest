-- =============================================================================
-- Kinnest: database schema for Supabase
--
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query →
-- paste this whole file → Run. It is safe to run again (it skips what exists).
--
-- What it sets up
--   families          one row per family (name + shared settings)
--   family_members    who belongs to which family, and their role
--   family_invites    invite codes / links for joining a family
--   records           every Kinnest record (groceries, tasks, events, …)
--   storage bucket    "documents" for attached files, private per family
--
-- Security model
--   Row Level Security is ON for every table. A signed-in user can only read
--   or change rows of families they belong to. Joining, inviting, changing
--   roles and leaving only happen through the functions below, which check
--   the caller's role. The public "anon" key alone cannot read anything.
-- =============================================================================

-- ------------------------------------------------------------------ Tables ---

create table if not exists public.families (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  settings    jsonb not null default '{}'::jsonb check (octet_length(settings::text) <= 100000),
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.family_members (
  family_id     uuid not null references public.families (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  role          text not null default 'member' check (role in ('owner', 'admin', 'member')),
  member_id     text not null default '' check (char_length(member_id) <= 64),
  display_name  text not null default '' check (char_length(display_name) <= 80),
  email         text not null default '',
  joined_at     timestamptz not null default now(),
  primary key (family_id, user_id)
);
create index if not exists family_members_user_idx on public.family_members (user_id);

create table if not exists public.family_invites (
  code        text primary key,
  family_id   uuid not null references public.families (id) on delete cascade,
  role        text not null default 'member' check (role in ('admin', 'member')),
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  max_uses    integer not null default 20 check (max_uses between 1 and 100),
  uses        integer not null default 0
);
create index if not exists family_invites_family_idx on public.family_invites (family_id);

create table if not exists public.records (
  family_id   uuid not null references public.families (id) on delete cascade,
  collection  text not null check (collection in (
                'members', 'groceries', 'expenses', 'events', 'tasks', 'reminders', 'documents',
                'medicines', 'appointments', 'inventory', 'dates', 'contacts', 'updates', 'activity')),
  id          text not null check (char_length(id) between 1 and 64),
  data        jsonb not null check (octet_length(data::text) <= 1000000),
  deleted     boolean not null default false,
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid(),
  primary key (family_id, collection, id)
);

-- Realtime needs the full old row to route updates to the right family.
alter table public.records replica identity full;
alter table public.families replica identity full;
alter table public.family_members replica identity full;

-- ----------------------------------------------------------------- Helpers ---
-- SECURITY DEFINER so they can look up membership without being blocked by
-- the very policies that call them. search_path is pinned for safety.

create or replace function public.is_family_member(fid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.family_members m where m.family_id = fid and m.user_id = auth.uid());
$$;

create or replace function public.is_family_admin(fid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.family_members m
                 where m.family_id = fid and m.user_id = auth.uid() and m.role in ('owner', 'admin'));
$$;

create or replace function public.family_role(fid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.role from public.family_members m where m.family_id = fid and m.user_id = auth.uid();
$$;

-- Storage paths are "<family id>/<document id>". Never errors on odd paths.
create or replace function public.can_access_family_path(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  folder text := split_part(object_name, '/', 1);
begin
  if folder !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return false;
  end if;
  return public.is_family_member(folder::uuid);
end;
$$;

-- ---------------------------------------------------------------- Triggers ---

create or replace function public.touch_record()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then
    new.family_id := old.family_id;      -- records can't be moved to another family
    new.collection := old.collection;
    new.id := old.id;
  end if;
  return new;
end;
$$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.touch_record();

create or replace function public.touch_family()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  return new;
end;
$$;
drop trigger if exists families_touch on public.families;
create trigger families_touch before update on public.families
  for each row execute function public.touch_family();

-- ---------------------------------------------------------------- Policies ---

alter table public.families       enable row level security;
alter table public.family_members enable row level security;
alter table public.family_invites enable row level security;
alter table public.records        enable row level security;

drop policy if exists "members read their family" on public.families;
create policy "members read their family" on public.families
  for select to authenticated using (public.is_family_member(id));

-- Any member can change shared settings (name, currency, budget, categories),
-- just as any member can edit the family's records. Admin-only actions
-- (invites, roles, removing people, deleting the family) are the functions below.
drop policy if exists "admins update their family" on public.families;
drop policy if exists "members update their family" on public.families;
create policy "members update their family" on public.families
  for update to authenticated using (public.is_family_member(id)) with check (public.is_family_member(id));

drop policy if exists "members see their family's members" on public.family_members;
create policy "members see their family's members" on public.family_members
  for select to authenticated using (public.is_family_member(family_id));

drop policy if exists "admins see invites" on public.family_invites;
create policy "admins see invites" on public.family_invites
  for select to authenticated using (public.is_family_admin(family_id));

drop policy if exists "admins delete invites" on public.family_invites;
create policy "admins delete invites" on public.family_invites
  for delete to authenticated using (public.is_family_admin(family_id));

drop policy if exists "members read records" on public.records;
create policy "members read records" on public.records
  for select to authenticated using (public.is_family_member(family_id));

drop policy if exists "members add records" on public.records;
create policy "members add records" on public.records
  for insert to authenticated with check (public.is_family_member(family_id));

drop policy if exists "members change records" on public.records;
create policy "members change records" on public.records
  for update to authenticated using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

drop policy if exists "members delete records" on public.records;
create policy "members delete records" on public.records
  for delete to authenticated using (public.is_family_member(family_id));

-- Table privileges: nothing for anonymous visitors; membership changes go
-- through the functions below, never direct writes.
revoke all on public.families, public.family_members, public.family_invites, public.records from anon;
revoke all on public.families, public.family_members, public.family_invites, public.records from authenticated;
grant select, update (name, settings) on public.families to authenticated;
grant select on public.family_members to authenticated;
grant select, delete on public.family_invites to authenticated;
grant select, insert, update, delete on public.records to authenticated;

-- --------------------------------------------------------------- Functions ---

-- Create a family; the caller becomes its owner.
create or replace function public.create_family(family_name text, family_settings jsonb default '{}'::jsonb,
                                                my_name text default '', my_member_id text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  fid uuid;
begin
  if uid is null then raise exception 'You need to be signed in.'; end if;
  if coalesce(btrim(family_name), '') = '' then raise exception 'Give your family a name.'; end if;
  if (select count(*) from public.family_members where user_id = uid) >= 5 then
    raise exception 'You can belong to at most 5 families.';
  end if;
  insert into public.families (name, settings, created_by)
    values (left(btrim(family_name), 80), coalesce(family_settings, '{}'::jsonb), uid)
    returning id into fid;
  insert into public.family_members (family_id, user_id, role, member_id, display_name, email)
    values (fid, uid, 'owner', left(coalesce(my_member_id, ''), 64), left(coalesce(my_name, ''), 80),
            coalesce((select u.email from auth.users u where u.id = uid), ''));
  return fid;
end;
$$;

-- Create an invite code (admins and owners). Codes are 10 characters, valid 7 days.
create or replace function public.create_invite(fid uuid, invite_role text default 'member')
returns public.family_invites language plpgsql security definer set search_path = '' as $$
declare
  inv public.family_invites;
begin
  if not public.is_family_admin(fid) then raise exception 'Only family admins can invite people.'; end if;
  if invite_role not in ('admin', 'member') then raise exception 'Unknown role.'; end if;
  if (select count(*) from public.family_invites where family_id = fid and expires_at > now()) >= 20 then
    raise exception 'This family has too many open invites. Revoke some first.';
  end if;
  insert into public.family_invites (code, family_id, role, created_by)
    values (upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)), fid, invite_role, auth.uid())
    returning * into inv;
  return inv;
end;
$$;

-- What an invite is for, so the joining screen can show the family's name.
create or replace function public.preview_invite(invite_code text)
returns table (family_name text, role text, expired boolean) language sql stable security definer set search_path = '' as $$
  select f.name, i.role, (i.expires_at <= now() or i.uses >= i.max_uses)
  from public.family_invites i join public.families f on f.id = i.family_id
  where i.code = upper(btrim(invite_code)) and auth.uid() is not null;
$$;

-- Join a family with an invite code. Returns the family id.
create or replace function public.join_family(invite_code text, my_name text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  inv public.family_invites;
begin
  if uid is null then raise exception 'You need to be signed in.'; end if;
  select * into inv from public.family_invites where code = upper(btrim(invite_code)) for update;
  if not found then raise exception 'That invite code doesn''t exist. Check it and try again.'; end if;
  if exists (select 1 from public.family_members where family_id = inv.family_id and user_id = uid) then
    return inv.family_id;
  end if;
  if inv.expires_at <= now() or inv.uses >= inv.max_uses then
    raise exception 'This invite has expired. Ask for a new one.';
  end if;
  if (select count(*) from public.family_members where user_id = uid) >= 5 then
    raise exception 'You can belong to at most 5 families.';
  end if;
  insert into public.family_members (family_id, user_id, role, display_name, email)
    values (inv.family_id, uid, inv.role, left(coalesce(my_name, ''), 80),
            coalesce((select u.email from auth.users u where u.id = uid), ''));
  update public.family_invites set uses = uses + 1 where code = inv.code;
  return inv.family_id;
end;
$$;

-- Link your login to one of the family's member profiles, and set your name.
create or replace function public.set_my_member_link(fid uuid, my_member_id text, my_name text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.family_members
     set member_id = left(coalesce(my_member_id, ''), 64),
         display_name = coalesce(left(my_name, 80), display_name)
   where family_id = fid and user_id = auth.uid();
  if not found then raise exception 'You''re not in this family.'; end if;
end;
$$;

-- Make someone an admin or a member (admins and owners; the owner's role can't change).
create or replace function public.set_member_role(fid uuid, target uuid, new_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_family_admin(fid) then raise exception 'Only family admins can change roles.'; end if;
  if new_role not in ('admin', 'member') then raise exception 'Unknown role.'; end if;
  if target = auth.uid() then raise exception 'You can''t change your own role.'; end if;
  update public.family_members set role = new_role
   where family_id = fid and user_id = target and role <> 'owner';
  if not found then raise exception 'That person isn''t in this family, or is its owner.'; end if;
end;
$$;

-- Remove someone from the family (admins and owners; never the owner).
create or replace function public.remove_family_member(fid uuid, target uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_family_admin(fid) then raise exception 'Only family admins can remove people.'; end if;
  if target = auth.uid() then raise exception 'Use "Leave family" to remove yourself.'; end if;
  delete from public.family_members where family_id = fid and user_id = target and role <> 'owner';
  if not found then raise exception 'That person isn''t in this family, or is its owner.'; end if;
end;
$$;

-- Leave a family. The owner can't leave; they can delete the family instead.
create or replace function public.leave_family(fid uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.family_role(fid) = 'owner' then
    raise exception 'You own this family. Delete it, or ask for ownership to be handed over first.';
  end if;
  delete from public.family_members where family_id = fid and user_id = auth.uid();
end;
$$;

-- Delete a family and all of its records (owner only). Files are removed by the app first.
create or replace function public.delete_family(fid uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.family_role(fid), '') <> 'owner' then raise exception 'Only the family''s owner can delete it.'; end if;
  delete from public.families where id = fid;
end;
$$;

-- Delete your own account. Families you own pass to the longest-standing
-- remaining member (admins first), or are deleted if you were the only one.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  fam record;
  heir uuid;
begin
  if uid is null then raise exception 'You need to be signed in.'; end if;
  for fam in select family_id from public.family_members where user_id = uid and role = 'owner' loop
    select user_id into heir from public.family_members
     where family_id = fam.family_id and user_id <> uid
     order by (role = 'admin') desc, joined_at asc limit 1;
    if heir is null then
      delete from public.families where id = fam.family_id;
    else
      update public.family_members set role = 'owner' where family_id = fam.family_id and user_id = heir;
    end if;
  end loop;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.create_family(text, jsonb, text, text), public.create_invite(uuid, text),
  public.preview_invite(text), public.join_family(text, text), public.set_my_member_link(uuid, text, text),
  public.set_member_role(uuid, uuid, text), public.remove_family_member(uuid, uuid), public.leave_family(uuid),
  public.delete_family(uuid), public.delete_my_account() from public, anon;
grant execute on function public.create_family(text, jsonb, text, text), public.create_invite(uuid, text),
  public.preview_invite(text), public.join_family(text, text), public.set_my_member_link(uuid, text, text),
  public.set_member_role(uuid, uuid, text), public.remove_family_member(uuid, uuid), public.leave_family(uuid),
  public.delete_family(uuid), public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------- Realtime ---
-- Lets every family member's screen update within a second of a change.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'records') then
      alter publication supabase_realtime add table public.records;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'families') then
      alter publication supabase_realtime add table public.families;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'family_members') then
      alter publication supabase_realtime add table public.family_members;
    end if;
  end if;
end;
$$;

-- ---------------------------------------------------------------- Storage ----
-- Private bucket for document files. Paths: "<family id>/<document id>".

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'text/plain',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream'])
on conflict (id) do nothing;

drop policy if exists "family members read documents" on storage.objects;
create policy "family members read documents" on storage.objects
  for select to authenticated using (bucket_id = 'documents' and public.can_access_family_path(name));

drop policy if exists "family members upload documents" on storage.objects;
create policy "family members upload documents" on storage.objects
  for insert to authenticated with check (bucket_id = 'documents' and public.can_access_family_path(name));

drop policy if exists "family members replace documents" on storage.objects;
create policy "family members replace documents" on storage.objects
  for update to authenticated using (bucket_id = 'documents' and public.can_access_family_path(name))
  with check (bucket_id = 'documents' and public.can_access_family_path(name));

drop policy if exists "family members delete documents" on storage.objects;
create policy "family members delete documents" on storage.objects
  for delete to authenticated using (bucket_id = 'documents' and public.can_access_family_path(name));
