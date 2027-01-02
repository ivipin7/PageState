# Privacy

**PageStates collects nothing. Everything stays on your computer.**

There is no server, account, tracking or advertising. Nothing is sold or shared, because nothing is sent to us or to anyone else. The browser also enforces this: the extension's own pages are not allowed to make network requests (`connect-src 'none'` in [src/manifest.json](src/manifest.json)).

Your app still makes its own requests while it runs on the board, as it does in a normal tab.

## What it reads

The first time, PageStates shows what it reads and asks for your agreement. Before you agree, it knows only the address of the page you clicked it on. After that, it works only on `localhost` and `127.0.0.1`. It reads the page only when you click the PageStates icon and while a board is open. The one thing it does before that is to remember which buttons you clicked:

| What | Why | How long it is kept |
|---|---|---|
| The page, and the answers to its data requests | To show the states, and to point out problems | In memory, until the board closes |
| The page's cookies and storage, which may include your login to your own app | So that the views are signed in like your own tab | In the board's own tab, until it closes |
| The names of the last buttons and links you clicked, and of tabs you opened with the arrow keys, in your own `localhost` tabs, such as “Settings”, and where on the page they are, also while no board is open | So that the board opens on the section you are on, when that section has no address of its own | In the memory of that page only, until it loads again, goes to another address or is closed. At most 12 clicks. What you type is never read for this |
| The page's browser databases | So that the views work on copies, and never on your real data | As copies in your browser. They are deleted when the board closes, or the next time you open your app if its tab was closed first |

## What it remembers

In your browser only, and never synced:

- the requests and fields that you switched on or off, by name, for each `localhost` address
- that you agreed to the first screen, and have seen the introduction
- that an address may still have database copies to delete

## Your control

- Close the board, and PageStates stops reading the page. It still remembers the buttons you click in your `localhost` tabs, as described above.
- Remove the extension in Microsoft Edge under **Extensions > Manage extensions**, and everything it remembers is deleted. Open your app once after your last board first, so that no database copies are left.

## What the data is used for

Only for what you see on the board. It is never used for anything else, never sold, and never passed on.

## If you send feedback

**Send feedback** at the bottom of the board opens a form on GitHub. Opening it tells GitHub the version of PageStates, and the name and version of your browser and system, so that you don't have to look them up. Nothing about your page goes along. You write the rest yourself, and everyone can read what you submit.

## Questions and changes

Ask in the [issues of this repository](https://github.com/ivipin7/PageState/issues). If PageStates ever handles data differently, this page changes first, its history shows what changed, and the extension asks for your agreement again.
