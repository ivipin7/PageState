// The first screen, shown once, and again when PageStates reads something new. It says what PageStates reads, and nothing is read before the user agrees.
import { PRIVACY } from '../consent.ts';

export const Welcome = ({ agree }: { agree: () => void }) => (
  <main class="welcome">
    <h1>Before the board opens</h1>
    <p>PageStates shows six live copies of your page side by side, such as empty, slow or with a server error, so that you see what breaks. To do that, it reads the following, only on <code>localhost</code> and <code>127.0.0.1</code>:</p>
    <ul>
      <li><strong>Your page and the answers to its requests,</strong> while a board is open, to show each state and to point out problems.</li>
      <li><strong>Its cookies, storage and databases, which may include your login,</strong> so that the copies are signed in like your own tab. Also only while a board is open.</li>
      <li><strong>The names of the last buttons, links and tabs you used,</strong> also while no board is open, so that the board opens on the section you are on. They stay in the memory of that page until it loads again or is closed. What you type is never read for this.</li>
    </ul>
    <p>All of this stays in your browser. Nothing is sent to us or to anyone else. The copies are deleted when the board closes, or the next time you open your app if its tab was closed first. What stays is a short list of your choices, such as a request that you switched off.</p>
    <p class="answer"><button type="button" id="agree" onClick={agree}>Agree and open the board</button><a href={PRIVACY} target="_blank" rel="noreferrer">Read the privacy page</a></p>
    <p class="otherwise">If you don't agree, close this tab. So far, PageStates knows only the address of your page.</p>
  </main>
);
