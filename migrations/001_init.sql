create table if not exists designs (
  id uuid primary key,
  title text not null,
  room_type text not null,
  photo bytea not null,
  photo_mime text not null,
  thumb bytea not null,
  state jsonb not null,
  created_by text not null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists designs_updated_idx on designs (updated_at desc);
