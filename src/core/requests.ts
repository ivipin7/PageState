// What a request is, and what a view should do with it. Plain functions, no browser code.
import type { State } from './states.ts';

export const isRead = (method: string) => method === 'GET' || method === 'HEAD';
export const isJson = (contentType: string) => /[/+]json\b/i.test(contentType);

// Must match the END of the path. A looser rule would block files such as LogoutButton.tsx.
// The browser rule in rules.ts uses the same pattern, so it has to stay valid for both.
export const LOGOUT_PATTERN = '^https?://[^?#]*[/_.-](log[-_]?out|sign[-_]?out|log[-_]?off|sign[-_]?off)/?([?#].*)?$';
const LOGOUT = new RegExp(LOGOUT_PATTERN, 'i');
export const isLogout = (url: string) => LOGOUT.test(url);

const TRACKING = /(^|\.)(google-analytics|googletagmanager|segment|mixpanel|amplitude|posthog|hotjar|plausible|clarity|sentry|datadoghq|fullstory|intercom)\.(com|io|ms)$/;

const LOGIN = /^(re)?(new|fresh|issue)?[-_]?(access|refresh|auth|csrf|xsrf|id)?[-_]?(token|session|login)$|^(renew|refresh|csrf|xsrf|log[-_]?in|sign[-_]?in)$/;

// Files the framework loads for itself. Next.js and SvelteKit also send page data from such a folder: that may be changed.
const FRAMEWORK = /\/(_next\/(?!data\/)|_nuxt\/|_app\/(immutable\/|version\.json)|@(vite|fs|id)\/|node_modules\/|__(?!data\.json))|\.hot-update\.json$/;

/** Why a request is not simulated at the start, or null when it is page data. */
export function whyOff(url: string): string | null {
  const { hostname, pathname } = new URL(url);
  const parts = pathname.toLowerCase().split('/').filter(Boolean);
  if (TRACKING.test(hostname)) return 'Tracking';
  if (FRAMEWORK.test(pathname)) return 'Framework files';
  if (parts.some((p) => ['locale', 'locales', 'i18n', 'translations', 'lang'].includes(p))) return 'Translations';
  if (parts.some((p) => ['config', 'flags', 'features', 'manifest.json'].includes(p))) return 'Settings and feature flags';
  if (['me', 'session', 'user', 'userinfo', 'whoami', 'auth', 'accounts:lookup'].includes(parts.at(-1) ?? '')) return 'Who is logged in';
  if (/^accounts:(sign|update|create)/.test(parts.at(-1) ?? '')) return 'Login'; // Firebase
  // Renewing a login has to work, or every view would only show the signed-out page.
  if (LOGIN.test(parts.at(-1) ?? '')) return 'Login';
  return null;
}

/** The name used in "Choose requests", and to remember that choice. */
export function requestName(method: string, url: string, body = ''): string {
  const operation = method === 'POST' ? /"operationName"\s*:\s*"([^"]+)"/.exec(body)?.[1] ?? /^\s*\{\s*"query"\s*:\s*"\s*(?:query|mutation)\s+(\w+)/.exec(body)?.[1] : undefined;
  return `${method} ${new URL(url).pathname}${operation ? ` ${operation}` : ''}`;
}

export type Action =
  | 'native' // let it through as it is
  | 'ask' // ask the server, then change the answer
  | 'recorded' // the normal recorded answer
  | 'changed' // the recorded answer, changed for this state
  | 'wait' // no answer until "Let it finish"
  | 'fail' // error 500
  | 'block'; // never sent

export interface Situation {
  state: State;
  /** Original only: false while the page loads, true once saving is blocked. */
  protectedNow: boolean;
  method: string;
  url: string;
  /** What Original recorded for this request: data, something that is not data, or nothing. */
  recorded: 'data' | 'other' | null;
  /** Is the simulation switched on for this request? */
  on: boolean;
}

export function decide({ state, protectedNow, method, url, recorded, on }: Situation): Action {
  if (isLogout(url)) return 'block';
  if (state === 'original') {
    if (!protectedNow || isRead(method)) return 'native';
    return recorded ? 'recorded' : 'block';
  }
  if (!recorded && !isRead(method)) return 'block';
  if (recorded === 'other') return isRead(method) ? 'native' : 'recorded';
  if (!on) return recorded ? 'recorded' : 'native';
  if (state === 'slow') return 'wait';
  if (state === 'error') return 'fail';
  return recorded ? 'changed' : 'ask';
}
