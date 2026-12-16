/** Parse a push payload from send-reminders; tolerate plain text. Only same-site paths are opened. */
export interface PushNote {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export function notificationFromPush(text: string): PushNote {
  try {
    const o = JSON.parse(text) as Partial<PushNote>;
    const url =
      typeof o.url === 'string' && o.url.startsWith('/') && !o.url.startsWith('//') ? o.url : '/';
    return {
      title: typeof o.title === 'string' && o.title ? o.title : 'Debt-Free Tracker',
      body: typeof o.body === 'string' ? o.body : '',
      url,
      tag: typeof o.tag === 'string' ? o.tag : undefined,
    };
  } catch {
    return { title: 'Debt-Free Tracker', body: text, url: '/' };
  }
}

/**
 * The page a notification opens. `path` is an in-app path such as "/reminders" (already
 * checked by notificationFromPush). With #/ routing (GitHub Pages) it goes after the "#";
 * either way it stays inside the service worker's scope, so a sub-path deploy works.
 */
export function notificationTarget(path: string, scope: string, hashRouting: boolean): string {
  return hashRouting ? new URL(`#${path}`, scope).href : new URL(`.${path}`, scope).href;
}
