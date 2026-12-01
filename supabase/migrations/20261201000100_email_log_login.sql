-- Login-details emails (student portal accounts) are logged too.
alter table public.email_log drop constraint if exists email_log_kind_check;
alter table public.email_log add constraint email_log_kind_check check (kind in ('report', 'weekly', 'warning', 'login'));
