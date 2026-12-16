-- Phase 10: admin app support (§8.1).
select tests.ok(has_function_privilege('anon', 'public.has_accounts()', 'execute'),
  'signed-out visitors can ask whether any account exists');
select tests.ok(has_table_privilege('service_role', 'public.admin_audit', 'insert'),
  'service role writes the audit log');
select tests.ok(not has_table_privilege('authenticated', 'public.admin_audit', 'update'),
  'nobody can rewrite the audit log');

-- Phase 11: reminders.
select tests.ok(has_table_privilege('service_role', 'public.notifications_log', 'insert'),
  'send-reminders logs each reminder');
select tests.ok(not has_table_privilege('authenticated', 'public.notifications_log', 'select'),
  'clients cannot read notifications_log');
