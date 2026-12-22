import type { Habits, MyProfile, NotificationRow, OpPayloads, ReminderSettings } from '@dft/api';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

/** Where the profile photo is kept; the same for every upload, so a repeat send overwrites. */
export const avatarPathOf = (uid: string) => `${uid}/avatar.jpg`;

/** A waiting language, currency, profile, photo or install-prompt change shown on the profile. */
export function applyProfileOp(p: MyProfile | null, op: Op): MyProfile | null {
  if (!p) return p;
  switch (op.kind) {
    case 'prefs.save':
      return { ...p, ...(op.payload as OpPayloads['prefs.save']).prefs } as MyProfile;
    case 'profile.update': {
      // The email is not here: changing it needs the internet.
      const { fullName, phone, dob, annualIncome } = (op.payload as OpPayloads['profile.update'])
        .profile;
      return { ...p, fullName: fullName.trim(), phone, dob, annualIncome };
    }
    case 'avatar.upload':
      return { ...p, avatarPath: avatarPathOf(op.uid) };
    case 'avatar.remove':
      return { ...p, avatarPath: null };
    case 'install.seen':
      return { ...p, installPromptSeen: true };
    default:
      return p;
  }
}

/** A waiting Money Date change. */
export const applyHabitsOp = (h: Habits, op: Op): Habits =>
  op.kind === 'habits.save' ? (op.payload as OpPayloads['habits.save']).habits : h;

/** A waiting reminder settings change. */
export const applyRemindersOp = (s: ReminderSettings, op: Op): ReminderSettings =>
  op.kind === 'reminders.save' ? (op.payload as OpPayloads['reminders.save']).settings : s;

/**
 * Waiting "read" and delete changes shown on the inbox. A row read here shows the time the change
 * was made; one already read keeps its own.
 */
export function applyNotificationsOp(rows: NotificationRow[], op: Op): NotificationRow[] {
  if (op.kind === 'notifications.delete') {
    const { id } = op.payload as OpPayloads['notifications.delete'];
    return rows.some((r) => r.id === id) ? rows.filter((r) => r.id !== id) : rows;
  }
  if (op.kind !== 'notifications.markRead') return rows;
  const { ids } = op.payload as OpPayloads['notifications.markRead'];
  const hit = (r: NotificationRow) => !r.read_at && (ids === 'all' || ids.includes(r.id));
  return rows.some(hit) ? rows.map((r) => (hit(r) ? { ...r, read_at: op.createdAt } : r)) : rows;
}

/**
 * The bell's unread count with waiting changes taken off: `count` as the server last said, less
 * the rows of the inbox as last fetched (`rows`) that the waiting changes read or delete.
 */
export function unreadShown(
  count: number,
  rows: readonly NotificationRow[] | undefined,
  ops: readonly Op[],
): number {
  if (ops.some((o) => o.kind === 'notifications.markRead' && isAll(o))) return 0;
  if (!rows) return count;
  const after = ops.reduce((d, o) => applyNotificationsOp(d, o), [...rows]);
  const unread = new Set(after.filter((r) => !r.read_at).map((r) => r.id));
  const taken = rows.filter((r) => !r.read_at && !unread.has(r.id)).length;
  return Math.max(0, count - taken);
}
const isAll = (o: Op) => (o.payload as OpPayloads['notifications.markRead']).ids === 'all';

registerOverlay('profile', applyProfileOp);
registerOverlay('habits', applyHabitsOp);
registerOverlay('reminders', applyRemindersOp);
registerOverlay('notifications', applyNotificationsOp);
