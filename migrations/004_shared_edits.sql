alter table designs add column if not exists updated_by_name text not null default '';
alter table apartments add column if not exists updated_by_name text not null default '';

update designs set updated_by_name = created_by_name where updated_by_name = '';
update apartments set updated_by_name = created_by_name where updated_by_name = '';
