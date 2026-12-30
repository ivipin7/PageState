// A small shop page to try PageStates on: npm run demo, then open http://localhost:4600
// It looks finished, but it has four mistakes that are common in real apps. Can you see them on the board?
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const orders = [
  { id: 'A-1042', customer: 'Meera Nair', city: 'Kochi', item: 'Nilgiri black tea, 500 g', price: 640, sent: false },
  { id: 'A-1041', customer: 'Daniel Costa', city: 'Lisbon', item: 'Jasmine green tea, 250 g', price: 480, sent: false },
  { id: 'A-1040', customer: 'Aiko Tanaka', city: 'Osaka', item: 'Clay teapot, brown', price: 1850, sent: true },
  { id: 'A-1039', customer: 'Farid Haddad', city: 'Amman', item: 'Mint and lemon, 40 bags', price: 320, sent: true },
  { id: 'A-1038', customer: 'Lena Vogel', city: 'Bremen', item: 'Tasting box, 12 teas', price: 1290, sent: true },
];
const port = Number(process.env.PORT ?? 4600);

createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const json = (body) => setTimeout(() => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body)), 250);
  if (pathname === '/api/orders') return json({ orders });
  const sent = /^\/api\/orders\/([\w-]+)\/send$/.exec(pathname);
  if (sent && req.method === 'POST') {
    const order = orders.find((o) => o.id === sent[1]);
    if (order) order.sent = true;
    console.log(`Saved: ${sent[1]} was marked as sent`);
    return json({ ok: true });
  }
  if (pathname !== '/') return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(readFileSync(new URL('page.html', import.meta.url)));
}).listen(port, 'localhost', () => console.log(`Open http://localhost:${port} and click PageStates`));
