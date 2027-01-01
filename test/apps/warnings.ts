// Pages with one known problem each, and pages that are made well and must stay without a warning.
const REACT = `import React, { useEffect, useState } from 'react'; import { createRoot } from 'react-dom/client';
const done = () => setTimeout(() => (document.title = 'ready'));
const load = async () => { const r = await fetch('/api/orders'); if (!r.ok) throw new Error('Status ' + r.status); return (await r.json()).data; };
const Row = ({ o }) => <li>{o.title ?? 'No title'} from {o.seller.city ?? 'no city'} {o.code}</li>;
const show = (el) => createRoot(document.getElementById('root')).render(el);
const MENU = 'Home Orders Customers Products Reports Discounts Messages Reviews Team Billing Settings Help'.split(' ');
class Boundary extends React.Component { state = {}; static getDerivedStateFromError(error) { return { error }; } render() { return this.state.error ? <p>Something went wrong here</p> : this.props.children; } }
`;
// The address is different in each view, or the browser would load the pictures one after the other.
const PICTURES = `document.body.insertAdjacentHTML('beforeend', '<p>Orders</p><img alt="" src="/api/unhurried?' + Math.random() + '">'); document.title = 'ready';`;

export const WARNING_APPS = {
  // A missing city stops the whole page.
  crash: `${REACT} function App() { const [orders, set] = useState(null); useEffect(() => { load().then(set, () => set([])).finally(done); }, []); return <><h1>Orders</h1>{orders ? <ul>{orders.map((o) => <li key={o.id}>{o.title} from {o.seller.city.toUpperCase()}</li>)}</ul> : <p>Loading orders…</p>}</>; } show(<App />);`,
  // A mistake in the code makes it load itself again, for ever.
  endless: `document.title = 'ready'; setTimeout(() => location.reload(), 600);`,
  // A picture comes late, so there is time between the start of the page and its load event.
  pictures: PICTURES,
  // The same, but 0.8 seconds after that event it loads itself again.
  hurried: `${PICTURES} addEventListener('load', () => setTimeout(() => location.reload(), 800));`,
  // The same page after somebody repaired the code.
  repaired: `${REACT} function App() { const [orders, set] = useState(null), [failed, fail] = useState(false); useEffect(() => { load().then(set, () => fail(true)).finally(done); }, []); return <><h1>Orders</h1>{failed ? <p>Your orders did not load. Try again later.</p> : orders ? orders.length ? <ul>{orders.map((o) => <Row key={o.id} o={o} />)}</ul> : <p>No orders yet</p> : <p>Loading orders…</p>}</>; } show(<App />);`,
  // A crash, but inside an error boundary and next to a big menu.
  boundary: `${REACT} function Main() { const [orders, set] = useState(null); useEffect(() => { load().then(set, () => set([])).finally(done); }, []); return orders ? <ul>{orders.map((o) => <li key={o.id}>{o.title} from {o.seller.city.toUpperCase()}</li>)}</ul> : <p>Loading orders…</p>; }
    show(<>{MENU.map((m) => <p key={m}>{m}</p>)}<Boundary><Main /></Boundary></>);`,
  // React Query tries a failed request three more times, for about 7 seconds. Then this page says so, as it should.
  patient: `${REACT} import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
    function App() { const q = useQuery({ queryKey: ['orders'], queryFn: load }); useEffect(() => { if (!q.isLoading) done(); }, [q.isLoading]); return <><h1>Orders</h1>{q.isLoading ? <p>Loading orders…</p> : q.error ? <p>Your orders did not load. Try again later.</p> : q.data.length ? <ul>{q.data.map((o) => <Row key={o.id} o={o} />)}</ul> : <p>You have no orders yet</p>}</>; }
    show(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>);`,
  // One spinner that never stops after an error, one text that cannot wrap, and one missing name that shows as null.
  careless: `${REACT} document.head.insertAdjacentHTML('beforeend', '<style>@keyframes spin { to { rotate: 1turn; } } .spin { width: 40px; height: 40px; border: 4px solid; animation: spin 1s linear infinite; } b { white-space: nowrap; font-size: 40px; }</style>');
    function App() { const [orders, set] = useState(null), [failed, fail] = useState(false); useEffect(() => { load().then(set, () => fail(true)).finally(done); }, []); return <><h1>Orders</h1>{failed && <p>Your orders did not load. Try again later.</p>}{orders ? <ul>{orders.map((o) => <li key={o.id}><b>{String(o.title)}</b> {o.code}</li>)}</ul> : <div className="spin" />}</>; } show(<App />);`,
  // The crash from above, on a page that also sends reports with the time in them, in the three ways that apps do.
  reports: `${REACT} navigator.sendBeacon('/save/beacon', String(performance.now())); fetch('/save/visit', { method: 'POST', body: String(performance.now()) }); fetch('/save/silent', { method: 'POST', mode: 'no-cors', body: String(performance.now()) });
    function App() { const [orders, set] = useState(null); useEffect(() => { load().then(set, () => set([])).finally(done); }, []); return <><h1>Orders</h1>{orders ? <ul>{orders.map((o) => <li key={o.id}>{o.title} from {o.seller.city.toUpperCase()}</li>)}</ul> : <p>Loading orders…</p>}</>; } show(<App />);`,
  // Reads its data with a POST that is different every time, so the simulated views get no real answer. After an error it loads forever.
  different: `${REACT} function App() { const [orders, set] = useState(null); useEffect(() => { fetch('/graphql', { method: 'POST', body: JSON.stringify({ operationName: 'Orders', at: performance.now() }) }).then((r) => r.json()).then((d) => set(d.data.orders)).catch(() => {}).finally(done); }, []); return <><h1>Orders</h1>{orders ? <ul>{orders.map((o) => <Row key={o.id} o={o} />)}</ul> : <p>Loading orders…</p>}</>; } show(<App />);`,
  // A good dashboard. It asks for its numbers until now, so that POST is different every time, and the answer has only numbers and an empty list.
  numbers: `${REACT} const ask = async () => { const r = await fetch('/api/numbers', { method: 'POST', body: JSON.stringify({ until: performance.now() }) }); if (!r.ok) throw new Error('Status ' + r.status); return r.json(); };
    function Numbers() { const [n, set] = useState(null), [failed, fail] = useState(false); useEffect(() => { ask().then(set, () => fail(true)); }, []); return <p>{failed ? 'The numbers did not load. Try again later.' : n ? n.totals.open + ' open, ' + n.late.length + ' late' : 'Loading numbers…'}</p>; }
    function App() { const [orders, set] = useState(null), [failed, fail] = useState(false); useEffect(() => { load().then(set, () => fail(true)).finally(done); }, []); return <><h1>Orders</h1><Numbers />{failed ? <p>Your orders did not load. Try again later.</p> : !orders ? <p>Loading orders…</p> : orders.length ? <ul>{orders.map((o) => <Row key={o.id} o={o} />)}</ul> : <p>No orders yet</p>}</>; } show(<App />);`,
  // A good page with Google's language chooser, which is not there in every view: only in Slow and Server error, or with ?empty in Empty and Server error.
  chooser: `${REACT} const Chooser = () => <div className="skiptranslate goog-te-gadget"><div><select><option>Select Language</option><option>Hindi</option></select></div>Powered by <span><a href="#"><img width="37" height="14" alt="" />Translate</a></span></div>;
    function App() { const [orders, set] = useState(null), [failed, fail] = useState(false), withEmpty = location.search === '?empty'; useEffect(() => { load().then(set, () => fail(true)).finally(done); }, []);
    return <>{(failed || (withEmpty ? orders?.length === 0 : !orders)) && <Chooser />}<h1>Orders</h1>{failed ? <p>Your orders did not load. Try again later.</p> : !orders ? <p>Loading orders…</p> : orders.length ? <ul>{orders.map((o) => <Row key={o.id} o={o} />)}</ul> : <p>No orders yet</p>}</>; } show(<App />);`,
  // After an error it loads itself again, for ever, and never shows anything for long.
  again: `${REACT} function App() { const [orders, set] = useState(null); useEffect(() => { load().then(set, () => setTimeout(() => location.reload(), 600)).finally(done); }, []); return <><h1>Orders</h1>{orders ? orders.length ? <ul>{orders.map((o) => <Row key={o.id} o={o} />)}</ul> : <p>No orders yet</p> : <p>Loading orders…</p>}</>; } show(<App />);`,
  // The same, but it waits long enough between two tries that each page can be judged.
  retry: `${REACT} function App() { const [orders, set] = useState(null); useEffect(() => { load().then(set, () => setTimeout(() => location.reload(), 2500)).finally(done); }, []); return <><h1>Orders</h1>{orders ? orders.length ? <ul>{orders.map((o) => <Row key={o.id} o={o} />)}</ul> : <p>No orders yet</p> : <p>Loading orders…</p>}</>; } show(<App />);`,
  // Goes to the login page after any error.
  strict: `${REACT} function App() { const [orders, set] = useState(null), [path, go] = useState(location.pathname); useEffect(() => { load().then(set, () => { history.pushState({}, '', '/login'); go('/login'); }).finally(done); }, []); window.browse = () => { history.pushState({}, '', '/orders/1'); go('/orders/1'); };
    return path === '/login' ? <p>Please sign in</p> : <><h1>Orders</h1><button id="first" onClick={() => window.browse()}>First order</button>{path === '/orders/1' ? <p>One order only</p> : orders ? <ul>{orders.map((o) => <Row key={o.id} o={o} />)}</ul> : <p>Loading orders…</p>}</>; } show(<App />);`,
  // Well made: numbers, a clock that never stops, a report that the page sends by itself, and clear words for every state.
  careful: `${REACT} function Clock() { const [t, tick] = useState(0); useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(i); }, []); return <p>Open for {t} ticks</p>; }
    function App() { const [s, set] = useState({}); useEffect(() => { load().then((orders) => set({ orders }), () => set({ failed: true })).finally(done); setTimeout(() => fetch('/save/report', { method: 'POST' }), 11500); }, []); const n = s.orders?.length ?? 0;
    return <>{MENU.map((m) => <p key={m}>{m}</p>)}<Clock /><h1>Orders</h1><p>{n}</p><p>{n * 2}</p><p>{n * 3}</p><p>{n * 4}</p>{s.failed ? <p role="alert">Your orders did not load. Try again later.</p> : !s.orders ? <p>Loading orders…</p> : n ? <ul>{s.orders.map((o) => <Row key={o.id} o={o} />)}</ul> : <p>You have no orders yet</p>}</>; } show(<App />);`,
};
