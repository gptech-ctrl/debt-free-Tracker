-- Recovery codes are no longer offered: password reset is by the emailed 6-digit code only.
-- Drop the table the old verify-recovery-code Edge Function used, and its feature switch.
drop table if exists public.recovery_codes;

update public.app_config
   set value = value - 'recovery'
 where key = 'features';
