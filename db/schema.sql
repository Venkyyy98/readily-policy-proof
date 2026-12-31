drop table if exists pages, policies;
create table policies (
  id serial primary key,
  policy_no text not null,
  file_name text not null unique,
  folder text not null,
  programs text[] not null
);
create table pages (
  id serial primary key,
  policy_id int not null references policies(id) on delete cascade,
  page_no int not null,
  content text not null,
  search tsvector generated always as (to_tsvector('english', content)) stored
);
create index on pages using gin(search);
