/** Never waits longer for a picture or a stylesheet that says nothing. */
const WAIT_MS = 1500;
/** Browsers not telling when printing ends: the frame goes a minute later. */
const KEPT_MS = 60_000;

/**
 * Prints the note alone, drawn by the page's own styles, in a frame of its own: the app around
 * it stays off the paper.
 */
export async function printPage({
  title,
  cover,
  html,
}: {
  title: string;
  cover: string | null;
  html: string;
}) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.append(frame);
  const target = frame.contentDocument;
  const view = frame.contentWindow;
  if (!target || !view) {
    frame.remove();
    throw new Error('No frame to print from.');
  }
  target.title = title;
  for (const style of document.querySelectorAll('link[rel="stylesheet"], style')) {
    target.head.append(style.cloneNode(true));
  }
  const heading = target.createElement('h1');
  heading.textContent = title;
  const page = target.createElement('div');
  page.className = 'prose note-editor';
  if (cover) {
    const picture = target.createElement('img');
    picture.src = cover;
    page.append(picture);
  }
  page.append(heading);
  page.insertAdjacentHTML('beforeend', html);
  target.body.append(page);

  await Promise.all(
    [...target.querySelectorAll('link[rel="stylesheet"]'), ...target.images].map(
      (element) =>
        new Promise<void>((resolve) => {
          if (element instanceof HTMLImageElement && element.complete) resolve();
          element.addEventListener('load', () => resolve(), { once: true });
          element.addEventListener('error', () => resolve(), { once: true });
          setTimeout(resolve, WAIT_MS);
        }),
    ),
  );
  view.addEventListener('afterprint', () => frame.remove(), { once: true });
  view.focus();
  view.print();
  setTimeout(() => frame.remove(), KEPT_MS);
}
