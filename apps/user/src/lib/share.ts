/** The address "Share the app" sends: the one set for this build, else the app's own. */
export function appShareUrl(origin: string, base: string, override?: string): string {
  return override || new URL(base, origin).href;
}

export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
