create table if not exists apartments (
  id uuid primary key,
  title text not null,
  thumb bytea not null,
  state jsonb not null,
  created_by text not null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists apartments_updated_idx on apartments (updated_at desc);
