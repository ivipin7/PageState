// Runs in the extension's own world, so the page cannot see it.
// It checks that the frame is on our own board, and handles logins, which never go through page messages, a frame name or an address.
import { COOKIES, WRITES } from './isolate.ts';
import { readName, sayOurBoard } from './link.ts';

export interface Login { session: [string, string][]; cookie: string }
export interface LoginAfterLoad { session: [string, string][]; cookieWrites: string[] }

const view = readName(window.name);
const outermost = location.ancestorOrigins[location.ancestorOrigins.length - 1];

if (view && outermost === new URL(chrome.runtime.getURL('')).origin) {
  sayOurBoard();
  if (view.state === 'original') chrome.runtime.onMessage.addListener((m, _sender, reply) => {
    if (m.readLogin === view.code) reply({ session: Object.entries(sessionStorage).filter(([k]) => k !== COOKIES && k !== WRITES), cookieWrites: JSON.parse(sessionStorage.getItem(WRITES) ?? '[]') } satisfies LoginAfterLoad);
  });
  if (view.state === 'prepare') void prepare(view.code);
}

async function prepare(code: string) {
  const login: Login = await chrome.runtime.sendMessage({ needLogin: code });
  sessionStorage.clear();
  for (const [k, v] of login.session) sessionStorage.setItem(k, v);
  sessionStorage.setItem(COOKIES, login.cookie);
  await chrome.runtime.sendMessage({ loginReady: code });
}
