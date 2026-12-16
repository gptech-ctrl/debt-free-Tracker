-- Phase 4: the shared rate limiter (§18). Recovery codes were removed (20261216000300).

select tests.ok(has_function_privilege('service_role', 'public.hit_rate_limit(text,text,int,interval)', 'execute'),
  'service role can call hit_rate_limit');
select tests.ok(not has_function_privilege('anon', 'public.hit_rate_limit(text,text,int,interval)', 'execute')
            and not has_function_privilege('authenticated', 'public.hit_rate_limit(text,text,int,interval)', 'execute'),
  'clients cannot call hit_rate_limit');
select tests.ok(to_regclass('public.recovery_codes') is null, 'recovery_codes table removed');
select tests.ok(not ((select value from app_config where key = 'features') ? 'recovery'),
  'features has no recovery switch');

-- The limiter allows max hits per window, then refuses.
select tests.ok(hit_rate_limit('t:redeem', 'k', 2, interval '10 minutes')
            and hit_rate_limit('t:redeem', 'k', 2, interval '10 minutes')
            and not hit_rate_limit('t:redeem', 'k', 2, interval '10 minutes'),
  'hit_rate_limit refuses the third hit of two');
