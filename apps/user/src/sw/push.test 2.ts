import { describe, expect, it } from 'vitest';
import { notificationFromPush, notificationTarget } from './push';

describe('notificationFromPush', () => {
  it('reads the send-reminders payload', () => {
    expect(
      notificationFromPush(
        JSON.stringify({
          title: 'Debt-Free Tracker',
          body: 'Simpl · ₹1,500 due today',
          url: '/debts',
          tag: 'due|debt|x|2026-12-07',
        }),
      ),
    ).toEqual({
      title: 'Debt-Free Tracker',
      body: 'Simpl · ₹1,500 due today',
      url: '/debts',
      tag: 'due|debt|x|2026-12-07',
    });
  });
  it('never opens another site', () => {
    expect(notificationFromPush('{"url":"https://evil.example"}').url).toBe('/');
    expect(notificationFromPush('{"url":"//evil.example"}').url).toBe('/');
  });
  it('shows plain text as the body', () => {
    expect(notificationFromPush('hello')).toEqual({
      title: 'Debt-Free Tracker',
      body: 'hello',
      url: '/',
    });
  });
});

describe('notificationTarget', () => {
  it('opens in-app paths at the site root', () => {
    expect(notificationTarget('/reminders', 'https://app.example.com/', false)).toBe(
      'https://app.example.com/reminders',
    );
  });

  it('opens #/ routes under a GitHub Pages sub-path', () => {
    expect(notificationTarget('/reminders', 'https://me.github.io/debt-free/', true)).toBe(
      'https://me.github.io/debt-free/#/reminders',
    );
    expect(notificationTarget('/', 'https://me.github.io/debt-free/', true)).toBe(
      'https://me.github.io/debt-free/#/',
    );
  });
});
