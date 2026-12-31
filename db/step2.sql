create extension if not exists vector;
alter table pages add column if not exists embedding vector(1536);
create table if not exists answers (
  question_no int primary key,
  question text not null,
  answer text not null check (answer in ('Yes','No','Needs Review')),
  quote text,
  policy_no text,
  page_no int,
  reason text not null,
  review text,  -- Alex: 'approved' or 'rejected'
  created_at timestamptz not null default now()
);
alter table answers add column if not exists topic text;
