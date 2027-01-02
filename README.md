# PageStates

**See six live states of your page side by side, with one click.**

Your page looks fine on your computer, because your data is fine. Then a real user has an empty account, a slow connection, a very long name, or a server that fails.

PageStates is a browser extension for frontend developers. Click it on any page of your local app, and a board opens with six live copies of that page:

![The PageStates board: one orders page shown as Original, Empty, Slow, Server error, Long text and Missing data](docs/board.png)

This demo page looks finished, but the board shows four mistakes at once. It points out two of them itself: a broken server looks just like a week without orders, and one customer without a name crashes the page. The other two are easy to see: long names run into each other, and an empty list says nothing at all.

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

**It opens where you are.** Many apps keep a section, such as Settings, only in memory, so its address is the same as that of the start page. PageStates repeats your last clicks in every view, so that all six open on the section that your tab shows. If you go somewhere else in one view, press **Bring the other views here**, and the others follow.

Dates, codes and words that look like fixed values, such as `High` in a field called `priority`, stay as they are, because changing them would break pages that are fine. If Long text or Missing data still changes a field that never changes in real life, switch it off under the view.

## What it points out

| Warning | Example |
|---|---|
| The page, or a part of it, crashed | *Crashed: Cannot read properties of null (reading 'split')* |
| An error screen replaced the page | *An error screen replaced part of the page* |
| Nothing is shown, or only a title | *Blank page*, or *Almost blank: only “Tea shop” is left* |
| A failed page looks like another state | *Looks the same as Empty* |
| One part of the page belongs to another state | *Says “No orders yet”, like Empty*, or *Still says “Loading…”, like Slow* |
| Words from the code | *Shows the word “null”* |
| The page scrolls sideways | *Wider than the screen by 240 pixels* |
| The app went to another page | *Sent to another page: /login* |

A warning says what was seen, never that your page is wrong. No warning does not mean that all is well, so look through the views yourself.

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
3. Open your app on `localhost` and click the PageStates icon. The first time, it shows what it reads and asks if you agree.

No app at hand? Run `npm run demo` and open http://localhost:4600. Its four mistakes are marked in [demo/page.html](demo/page.html).

## Is it safe with my data?

It is made to be used while you are logged in to your own app.

- **Saving is blocked.** The page script stops every request that may change data, and a browser rule stops whatever gets past it. The simulated views load only after the browser has confirmed that rule.
- **You stay logged in.** Logging out is blocked. The views use their own copy of the page's storage, so they can't fill your real tab with changed data. The copies are deleted when the board closes, or the next time you open your app if its tab was closed first.
- **Your data stays on your computer.** There is no server, account or tracking. The extension's own pages are not allowed to make network requests (`connect-src 'none'` in [src/manifest.json](src/manifest.json)). [PRIVACY.md](PRIVACY.md) lists everything it reads and remembers.
- **It runs only on `localhost` and `127.0.0.1`.** While no board is open, it only remembers the names of the last buttons, links and tabs you used there, in the memory of that page. It never reads what you type for this.
- **Your clicks are repeated only after saving is blocked.** Switches, forms and buttons for signing out are left out.

Five things to know:

- **Original loads like a normal refresh.** If your page saves something while it loads, such as "mark as seen", that is sent once. After that, saving is blocked there too.
- **A plain link that changes data can't be recognised,** because it looks like any other link. Logout links with a usual name are blocked.
- **If your app uses a service worker or a shared worker,** saving through a worker may also be blocked in your other `localhost` tabs while the board is open. The board tells you when this happens.
- **Web workers stop in Original once the page has loaded,** and never start in the other views. The page script can't reach into a worker, so a worker could still change your real data. The board says so under Original.
- **Messages over a WebSocket are blocked by the page script only.** Browser rules can't stop them.

### Why the browser shows a warning

When you install it, the browser says that PageStates can read and change your data on `localhost`, and block content on any page. The second part is how saving is blocked. It has to work for any address, because the API of a local app is often on another domain.

## What works today

This is an early version. It has been tried on apps made with React, Vue, Angular and the Next.js Pages Router, with `fetch`, `XMLHttpRequest` and axios, in Chrome and Edge on Windows.

It can't do these things yet:

- Change data that the server put into the page before it arrived, as the Next.js App Router often does. The board tells you when it finds no requests.
- Simulate live connections, such as WebSocket.
- Show phone width.
- Go to a section that you reached by typing, with a list to choose from, with a double click or the right mouse button, or through a menu that the page builds only while the mouse is over it. Then the board says that your tab shows another part of your app.
- Go to a section whose button is missing in that state. Then the view says which button was not there. A section that asks for its data with a POST opens, but without that data.
- Notice text that runs over other text, or a crash inside a web component. You have to spot those yourself.

Not tested yet: macOS, apps that already use Mock Service Worker, and live code updates in every framework.

## Feedback

Click **Send feedback** at the bottom of the board, or open a [new issue](https://github.com/ivipin7/PageState/issues/new?template=feedback.yml). A wrong warning is worth reporting too. Everyone can read the issues, so leave out passwords and real customer data.

[CHANGELOG.md](CHANGELOG.md) lists what is new in each version.

## Work on it

```sh
npm run types          # check the types
npm test               # unit tests, a few seconds
npm run test:browser   # tests in a real browser, about two minutes
npm run pack           # one zip file for an extension store
```

The browser tests use Edge. Set `PS_BROWSER=chrome` to use Chrome. They run without a window. Set `PS_WINDOW=1` to use real ones, outside the screen: some problems with the mouse show up far more often there.

| Folder | What is in it |
|---|---|
| `src/core` | The rules: what a data request is, what counts as saving, and how each state changes an answer, and when a view gets a warning |
| `src/page` | The script inside each view: requests, saving and storage |
| `src/board` | The board: the safe loading order, and the screen |
| `src/rules.ts` | The browser rules that block saving and logging out |
| `test` | Unit tests, browser tests and the small apps they use |

The build is not minified, so you can compare `dist` with the source.

## License

[MIT](LICENSE)
