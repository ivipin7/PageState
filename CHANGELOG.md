# Changes

What is new in each version of PageStates.

## 0.2.0

- **The board opens on the section you are on,** also when that section has no address of its own. PageStates repeats your last clicks in every view, after saving is blocked. “Reload all” and “Reload view” stay there too.
- **Bring the other views here:** go somewhere in one view, and the other five follow.
- A view that can't get to the same place says which button was not there.
- Views are compared only when they show the same section. Before, a good page could get a wrong warning while only some of the views were on it.
- PageStates now remembers the names of the last buttons and links you clicked in your `localhost` tabs, in the memory of that page only. So it asks for your agreement again.

## 0.1.0

The first version for the extension stores.

- Six live states of a page on `localhost`: Original, Empty, Slow, Server error, Long text and Missing data.
- Warnings for crashes, blank pages, states that look alike, words from the code, and pages that scroll sideways.
- Saving and logging out are blocked while a board is open.
- The first board says what PageStates reads, and starts only after you agree.
- **Send feedback** at the bottom of the board.
