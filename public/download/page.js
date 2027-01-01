/* Landing page for Soccer Management Simulator: the download count and the player. */

/** The Internet Archive's embeddable player for this game. */
const PLAYER_URL = 'https://archive.org/embed/SoccerManagementSimulator_1020';

/** Shows the download count, or leaves it hidden when it isn't available or is still zero. */
const showDownloadCount = async () => {
  try {
    const response = await fetch('/api/download-count');
    if (!response.ok) return;
    const { count } = await response.json();
    if (!Number.isInteger(count) || count < 1) return;
    const text = `Downloaded ${count.toLocaleString('en')} ${count === 1 ? 'time' : 'times'}`;
    document.querySelectorAll('[data-count]').forEach((element) => {
      element.textContent = text;
      element.hidden = false;
    });
  } catch {
    // The page works without the count, for example on a local server.
  }
};

/** Swaps the still picture for the player. Nothing loads from the Archive before this. */
const startPlayer = () => {
  const frame = document.createElement('iframe');
  frame.src = PLAYER_URL;
  frame.title = 'Soccer Management Simulator, running in the Internet Archive emulator';
  frame.allow = 'fullscreen; autoplay; gamepad';
  frame.allowFullscreen = true;
  document.getElementById('player').replaceChildren(frame);
  frame.focus();
};

document.getElementById('start').addEventListener('click', startPlayer);

// A download adds one, so read the number again shortly after a click.
document.querySelectorAll('a[href="/api/download"]').forEach((link) =>
  link.addEventListener('click', () => setTimeout(showDownloadCount, 2500)));

// The Back button can restore an old copy of the page, so this also refreshes the count then.
window.addEventListener('pageshow', showDownloadCount);
