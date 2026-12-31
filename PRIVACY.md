# Privacy

**PageStates collects nothing. Everything stays on your computer.**

There is no server, account, tracking or advertising. Nothing is sold or shared, because nothing is sent to us or to anyone else. The browser also enforces this: the extension's own pages are not allowed to make network requests (`connect-src 'none'` in [src/manifest.json](src/manifest.json)).

Your app still makes its own requests while it runs on the board, as it does in a normal tab.

## What it reads

Only when you click the PageStates icon, only on `localhost` and `127.0.0.1`, and only while a board is open:

| What | Why | How long it is kept |
|---|---|---|
| The page, and the answers to its data requests | To show the states, and to point out problems | In memory, until the board closes |
| The page's cookies and storage, which may include your login to your own app | So that the views are signed in like your own tab | In the board's own tab, until it closes |
| The page's browser databases | So that the views work on copies, and never on your real data | As copies in your browser. They are deleted when the board closes, or the next time you open your app if its tab was closed first |

## What it remembers

In your browser only, and never synced:

- the requests and fields that you switched on or off, by name, for each `localhost` address
- that you have seen the introduction
- that an address may still have database copies to delete

## Your control

- Close the board, and PageStates stops reading the page.
- Remove the extension in Microsoft Edge under **Extensions > Manage extensions**, and everything it remembers is deleted. Open your app once after your last board first, so that no database copies are left.

## Questions and changes

Ask in the [issues of this repository](https://github.com/ivipin7/PageState/issues). If PageStates ever handles data differently, this page changes first, and its history shows what changed.
