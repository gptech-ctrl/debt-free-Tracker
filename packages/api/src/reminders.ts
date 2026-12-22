/** Reminders: settings, push subscriptions and the test notification (§13.1). */
import { withStatus, type DftClient } from './client';
import { REMINDER_DEFAULTS, withDefaults, type ReminderSettings } from './settings';

const must = <T>(r: { data: T; error: unknown; status?: number }): T => {
  if (r.error) throw withStatus(r);
  return r.data;
};

export async function fetchReminderSettings(
  client: DftClient,
  userId: string,
): Promise<ReminderSettings> {
  const r = must(
    await client.from('user_settings').select('reminders').eq('user_id', userId).maybeSingle(),
  );
  return withDefaults(REMINDER_DEFAULTS, r?.reminders);
}

export async function saveReminderSettings(
  client: DftClient,
  userId: string,
  s: ReminderSettings,
): Promise<void> {
  must(
    await client
      .from('user_settings')
      .update({ reminders: s as never })
      .eq('user_id', userId),
  );
}

/** Store this browser's push subscription (endpoint is unique, so re-subscribing updates it). */
export async function savePushSubscription(
  client: DftClient,
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent?: string,
): Promise<void> {
  must(
    await client.from('push_subscriptions').upsert(
      {
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
        user_agent: userAgent ?? null,
      },
      { onConflict: 'endpoint' },
    ),
  );
}

export async function removePushSubscription(client: DftClient, endpoint: string): Promise<void> {
  must(await client.from('push_subscriptions').delete().eq('endpoint', endpoint));
}

/** Ask send-reminders to push a test notification to this user's devices. */
export async function sendTestNotification(client: DftClient): Promise<boolean> {
  const { data, error } = await client.functions.invoke<{ ok?: boolean; sent?: number }>(
    'send-reminders',
    { method: 'POST', body: { mode: 'test' } },
  );
  return !error && !!data?.ok;
}
