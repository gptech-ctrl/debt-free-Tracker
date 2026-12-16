# Remove recovery codes

**Intent:** Recovery codes are dropped everywhere. Password reset is by the emailed 6-digit code only.

**Goals:** No recovery-code screen after sign-up, no "Use my recovery code" option in Forgot password (user and admin apps), no recovery-code panel on Change password, no admin feature switch, no Edge Function, no database table.

**Non-goals:** The emailed reset code (Supabase `type: 'recovery'` OTP) stays unchanged.

**Constraints:** The live database already has the original migrations, so removal goes in a new migration (drop `recovery_codes`, remove the `recovery` key from the `features` config). Older migrations are left as they are. Both languages (en/ml) stay in sync.

**Approaches:** (1) Hide behind the existing feature switch: rejected, because the user wants it gone, not hidden. (2) Delete the code and add a new migration that drops the table: chosen. (3) Rewrite the old migrations: rejected, because the live DB has already applied them.

**Edge case:** If an admin turns email codes off, Forgot password shows "reset not available" (existing message).

**Left to the builder:** test updates, doc updates, regenerating DB types.
