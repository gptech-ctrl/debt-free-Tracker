-- Phase 4: the recovery-code Edge Function's database access (§10.3, §18).

select tests.ok(has_function_privilege('service_role', 'public.hit_rate_limit(text,text,int,interval)', 'execute'),
  'service role can call hit_rate_limit');
select tests.ok(not has_function_privilege('anon', 'public.hit_rate_limit(text,text,int,interval)', 'execute')
            and not has_function_privilege('authenticated', 'public.hit_rate_limit(text,text,int,interval)', 'execute'),
  'clients cannot call hit_rate_limit');
select tests.ok(has_table_privilege('service_role', 'public.recovery_codes', 'select,insert,update,delete'),
  'service role manages recovery_codes');
select tests.ok(not has_table_privilege('anon', 'public.recovery_codes', 'select')
            and not has_table_privilege('authenticated', 'public.recovery_codes', 'select'),
  'clients cannot read recovery_codes');

-- The limiter allows max hits per window, then refuses.
select tests.ok(hit_rate_limit('t:redeem', 'k', 2, interval '10 minutes')
            and hit_rate_limit('t:redeem', 'k', 2, interval '10 minutes')
            and not hit_rate_limit('t:redeem', 'k', 2, interval '10 minutes'),
  'hit_rate_limit refuses the third hit of two');
