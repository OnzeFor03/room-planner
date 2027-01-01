alter table designs add column if not exists stage text not null default 'production';
alter table apartments add column if not exists stage text not null default 'production';

create index if not exists designs_stage_updated_idx on designs (stage, updated_at desc);
create index if not exists apartments_stage_updated_idx on apartments (stage, updated_at desc);
