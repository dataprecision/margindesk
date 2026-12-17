/**
 * The one-time value that ties a Zoho "Connect" click in Settings to the
 * callback Zoho sends the browser back to. Safe to import in the browser.
 */
export const ZOHO_CONNECT_COOKIE = {
  books: "zoho_books_connect",
  people: "zoho_people_connect",
} as const;

export type ZohoService = keyof typeof ZOHO_CONNECT_COOKIE;

/**
 * Browser only. Remembers a fresh random value in a short-lived cookie and
 * returns it, to be sent to Zoho as the `state` parameter.
 */
export function startZohoConnect(service: ZohoService): string {
  const state = crypto.randomUUID();
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${ZOHO_CONNECT_COOKIE[service]}=${state}; Path=/; Max-Age=600; SameSite=Lax${secure}`;
  return state;
}
