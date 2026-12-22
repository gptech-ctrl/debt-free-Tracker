import { describe, expect, it } from 'vitest';
import type { MyProfile, NotificationRow, ReminderSettings } from '@dft/api';
import type { Op } from '../store';
import {
  applyHabitsOp,
  applyNotificationsOp,
  applyProfileOp,
  applyRemindersOp,
  unreadShown,
} from './settings';

const op = (kind: string, payload: unknown, o: Partial<Op> = {}): Op => ({
  id: 'op1',
  uid: 'u1',
  seq: 1,
  kind,
  payload,
  base: null,
  rows: [],
  creates: [],
  needs: [],
  label: { area: 'settings', title: '' },
  createdAt: '2026-12-20T10:00:00Z',
  status: 'pending',
  tries: 0,
  ...o,
});

/** Applied twice, as a re-render does: must show the same. */
const twice = <T>(f: (d: T, o: Op) => T, d: T, o: Op): T => {
  const once = f(d, o);
  expect(f(once, o)).toEqual(once);
  return once;
};

const me: MyProfile = {
  id: 'u1',
  fullName: 'Asha Menon',
  email: 'asha@example.com',
  phone: '9847011111',
  avatarPath: null,
  role: 'user',
  lang: 'en',
  currency: 'INR',
  mustChangePassword: false,
  disabled: false,
  installPromptSeen: false,
  dob: '1990-04-01',
  annualIncome: 600000,
  createdAt: '2026-01-01T00:00:00Z',
};

describe('profile overlay', () => {
  it('profile.update shows the new name, phone, birthday and income, not the email', () => {
    const o = op('profile.update', {
      userId: 'u1',
      currentEmail: 'asha@example.com',
      profile: {
        fullName: ' Asha M ',
        email: 'asha@example.com',
        phone: '9847022222',
        dob: '1991-05-02',
        annualIncome: null,
      },
    });
    expect(twice(applyProfileOp, me, o)).toEqual({
      ...me,
      fullName: 'Asha M',
      phone: '9847022222',
      dob: '1991-05-02',
      annualIncome: null,
    });
  });

  it('prefs, photo and install prompt', () => {
    expect(
      twice(applyProfileOp, me, op('prefs.save', { userId: 'u1', prefs: { lang: 'ml' } })),
    ).toEqual({ ...me, lang: 'ml' });
    const up = twice(applyProfileOp, me, op('avatar.upload', { userId: 'u1' }));
    expect(up?.avatarPath).toBe('u1/avatar.jpg');
    expect(twice(applyProfileOp, up, op('avatar.remove', { userId: 'u1' }))?.avatarPath).toBe(null);
    expect(twice(applyProfileOp, me, op('install.seen', { userId: 'u1' }))?.installPromptSeen).toBe(
      true,
    );
  });

  it('no profile yet, or another kind: left alone', () => {
    expect(applyProfileOp(null, op('avatar.remove', { userId: 'u1' }))).toBeNull();
    expect(applyProfileOp(me, op('habits.save', {}))).toBe(me);
  });
});

describe('habits and reminders overlays', () => {
  it('show the saved settings, once', () => {
    const h = { money_dates: { '2026-12': ['debts'] } };
    expect(twice(applyHabitsOp, { money_dates: {} }, op('habits.save', { habits: h }))).toEqual(h);
    const s = { push: true, time: '09:00' } as ReminderSettings;
    expect(
      twice(applyRemindersOp, {} as ReminderSettings, op('reminders.save', { settings: s })),
    ).toEqual(s);
    expect(applyRemindersOp(s, op('habits.save', { habits: h }))).toBe(s);
  });
});

const row = (id: number, read_at: string | null = null) =>
  ({ id, read_at, kind: 'reminder', url: '/', vars: {} }) as unknown as NotificationRow;

describe('notifications overlay', () => {
  const rows = [row(1), row(2), row(3, '2026-12-19T00:00:00Z')];

  it('mark read: the rows named, or all, at the time of the change; read ones keep theirs', () => {
    const one = twice(applyNotificationsOp, rows, op('notifications.markRead', { ids: [1] }));
    expect(one.map((r) => r.read_at)).toEqual([
      '2026-12-20T10:00:00Z',
      null,
      '2026-12-19T00:00:00Z',
    ]);
    const all = twice(applyNotificationsOp, rows, op('notifications.markRead', { ids: 'all' }));
    expect(all.map((r) => r.read_at)).toEqual([
      '2026-12-20T10:00:00Z',
      '2026-12-20T10:00:00Z',
      '2026-12-19T00:00:00Z',
    ]);
  });

  it('delete takes the row out, once', () => {
    expect(
      twice(applyNotificationsOp, rows, op('notifications.delete', { id: 2 })).map((r) => r.id),
    ).toEqual([1, 3]);
  });

  it('the unread count takes off what waiting changes read, and not twice once landed', () => {
    const read1 = op('notifications.markRead', { ids: [1] });
    expect(unreadShown(2, rows, [])).toBe(2);
    expect(unreadShown(2, rows, [read1])).toBe(1);
    // Landed and refetched, the op not gone yet: the server already counts it.
    const landed = applyNotificationsOp(rows, read1);
    expect(unreadShown(1, landed, [read1])).toBe(1);
    expect(unreadShown(2, rows, [op('notifications.delete', { id: 2 })])).toBe(1);
    expect(unreadShown(5, undefined, [read1])).toBe(5);
    expect(unreadShown(5, rows, [op('notifications.markRead', { ids: 'all' })])).toBe(0);
  });
});
