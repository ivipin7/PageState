# PageStates

**See six live states of your page side by side, with one click.**

Your page looks fine on your computer, because your data is fine. Then a real user has an empty account, a slow connection, a very long name, or a server that fails.

PageStates is a browser extension for frontend developers. Click it on any page of your local app, and a board opens with six live copies of that page:

![The PageStates board: one orders page shown as Original, Empty, Slow, Server error, Long text and Missing data](docs/board.png)

This demo page looks finished, but the board shows four mistakes at once. A broken server looks just like a week without orders. An empty list says nothing. Long names run into each other. And one customer without a name leaves the page on "Loading orders…" forever.

| View | What it shows |
|---|---|
| **Original** | Your page as it is now |
| **Empty** | Every list is empty |
| **Slow** | The data has not arrived. "Let it finish" sends it |
| **Server error** | Every data request fails with a 500 |
| **Long text** | Every text is much longer |
| **Missing data** | Every second row lost its text |

There is nothing to set up: no mock files, no stories, and no changes to your code. PageStates loads your page once, records the answers of its data requests, and changes them for each view.

Click a view to open it at full size and use it like the real page.

## Try it

You need Chrome or Edge 130 or newer, and a current version of Node.js.

```sh
git clone https://github.com/ivipin7/PageState.git
cd PageState
npm ci
npm run build
```

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `dist` folder.
3. Open your app on `localhost` and click the PageStates icon.

No app at hand? Run `npm run demo` and open http://localhost:4600. Its four mistakes are marked in [demo/page.html](demo/page.html).

## Is it safe with my data?

It is made to be used while you are logged in to your own app.

- **Saving is blocked.** The page script stops every request that may change data, and a browser rule stops whatever gets past it. The simulated views load only after the browser has confirmed that rule.
- **You stay logged in.** Logging out is blocked. The views use their own copy of the page's storage, so they can't fill your real tab with changed data.
- **Your data stays on your computer.** There is no server, account or tracking. The extension's own pages are not allowed to make network requests (`connect-src 'none'` in [src/manifest.json](src/manifest.json)).
- **It runs only on `localhost` and `127.0.0.1`,** and only while a board is open.

Four things to know:

- **Original loads like a normal refresh.** If your page saves something while it loads, such as "mark as seen", that is sent once. After that, saving is blocked there too.
- **A plain link that changes data can't be recognised,** because it looks like any other link. Logout links with a usual name are blocked.
- **If your app uses a service worker or a shared worker,** saving through a worker may also be blocked in your other `localhost` tabs while the board is open. The board tells you when this happens.
- **Messages over a WebSocket are blocked by the page script only.** Browser rules can't stop them.

### Why the browser shows a warning

When you install it, the browser says that PageStates can read and change your data on `localhost`, and block content on any page. The second part is how saving is blocked. It has to work for any address, because the API of a local app is often on another domain.

## What works today

This is an early version. It has been tried on apps made with React, Vue, Angular and the Next.js Pages Router, with `fetch`, `XMLHttpRequest` and axios, in Chrome and Edge on Windows.

It can't do these things yet:

- Change data that the server put into the page before it arrived, as the Next.js App Router often does. The board tells you when it finds no requests.
- Simulate live connections, such as WebSocket.
- Show phone width.
- Point out the problems by itself. Warnings for crashed, blank and unchanged views come next.

Not tested yet: macOS, apps that already use Mock Service Worker, and live code updates in every framework.

## Work on it

```sh
npm run types          # check the types
npm test               # unit tests, a few seconds
npm run test:browser   # tests in a real browser, about a minute
```

The browser tests use Edge. Set `PS_BROWSER=chrome` to use Chrome.

| Folder | What is in it |
|---|---|
| `src/core` | The rules: what a data request is, what counts as saving, and how each state changes an answer |
| `src/page` | The script inside each view: requests, saving and storage |
| `src/board` | The board: the safe loading order, and the screen |
| `src/rules.ts` | The browser rules that block saving and logging out |
| `test` | Unit tests, browser tests and the small apps they use |

The build is not minified, so you can compare `dist` with the source.

## License

[MIT](LICENSE)
