create table if not exists rate_hits (
  id bigserial primary key,
  key text not null,
  hit_at timestamptz not null default now()
);

create index if not exists rate_hits_key_time_idx on rate_hits (key, hit_at desc);
