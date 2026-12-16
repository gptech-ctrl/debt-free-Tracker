// verify-recovery-code (§10.1 step 3, §10.3). Pure request handling; index.ts wires real deps.
//   mode "create": signed-in user gets a new recovery code, shown once; only its hash is kept.
//   mode "redeem": identifier + code + new password → sets the password with the service role.
import {
  checkNewPassword,
  generateRecoveryCode,
  hashRecoveryCode,
  newSalt,
  normalizeRecoveryCode,
  parseIdentifier,
  timingSafeEqualHex,
} from '../_shared/core/index.ts';

export interface Deps {
  /** User id for a valid user JWT, else null. */
  userFromJwt(jwt: string): Promise<string | null>;
  /** Fixed-window limiter; true when the hit is allowed. */
  hitRateLimit(bucket: string, key: string, max: number, windowMinutes: number): Promise<boolean>;
  findUserId(kind: 'email' | 'phone', value: string): Promise<string | null>;
  getCode(userId: string): Promise<{ code_hash: string; salt: string } | null>;
  saveCode(userId: string, codeHash: string, salt: string): Promise<void>;
  deleteCode(userId: string): Promise<void>;
  setPassword(userId: string, password: string): Promise<boolean>;
  clearMustChange(userId: string): Promise<void>;
  /** Sign the user out on every device (best effort). */
  revokeSessions(userId: string): Promise<void>;
  recoveryEnabled(): Promise<boolean>;
}

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });

const WINDOW_MIN = 10;
const tooMany = () => json(429, { ok: false, error: 'err_rate_limit', vars: { n: WINDOW_MIN } });
const badCode = () => json(400, { ok: false, error: 'fp_bad_code' });

export function clientIp(req: Request): string {
  return (req.headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim() || 'unknown';
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { ok: false, error: 'err_generic' });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json(400, { ok: false, error: 'err_generic' });
  }
  if (!(await deps.recoveryEnabled())) return json(403, { ok: false, error: 'fp_none' });

  if (body.mode === 'create') {
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const uid = jwt ? await deps.userFromJwt(jwt) : null;
    if (!uid) return json(401, { ok: false, error: 'err_generic' });
    if (!(await deps.hitRateLimit('recovery_create:user', uid, 5, 60))) return tooMany();
    const code = generateRecoveryCode();
    const salt = newSalt();
    await deps.saveCode(uid, await hashRecoveryCode(code, salt), salt);
    return json(200, { ok: true, code });
  }

  if (body.mode === 'redeem') {
    const ip = clientIp(req);
    if (!(await deps.hitRateLimit('recovery_redeem:ip', ip, 10, WINDOW_MIN))) return tooMany();
    const id = parseIdentifier(String(body.identifier ?? ''));
    const code = normalizeRecoveryCode(String(body.code ?? ''));
    const password = String(body.password ?? '');
    if (!id || !code) return badCode();
    if (!(await deps.hitRateLimit('recovery_redeem:id', id.value, 5, WINDOW_MIN))) return tooMany();
    if (checkNewPassword(password, password)) return json(400, { ok: false, error: 'err_pw_weak' });

    // Unknown account and wrong code look the same, so the endpoint doesn't reveal accounts.
    const uid = await deps.findUserId(id.kind, id.value);
    const row = uid ? await deps.getCode(uid) : null;
    if (!uid || !row) return badCode();
    const hash = await hashRecoveryCode(code, row.salt);
    if (!timingSafeEqualHex(hash, row.code_hash)) return badCode();

    if (!(await deps.setPassword(uid, password)))
      return json(500, { ok: false, error: 'err_generic' });
    await deps.clearMustChange(uid);
    // Whoever had the old password, or a stolen session, is signed out.
    await deps.revokeSessions(uid);
    // A code works once; the user can make a new one from Profile.
    await deps.deleteCode(uid);
    return json(200, { ok: true });
  }

  return json(400, { ok: false, error: 'err_generic' });
}
