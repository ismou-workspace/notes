import type { Awareness } from './connection';

/** How long a name stays once its owner stops writing. */
const NAMED_MS = 2000;

/** The others' cursors in the text: a line and, while they write, their name. */
export function createCarets(awareness: Awareness) {
  const names = new Map<string, HTMLElement>();
  const timers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

  const name = (label: HTMLElement) => {
    label.classList.remove('opacity-0');
    clearTimeout(timers.get(label));
    timers.set(
      label,
      setTimeout(() => label.classList.add('opacity-0'), NAMED_MS),
    );
  };

  const moved = ({ updated }: { updated: number[] }) => {
    for (const client of updated) {
      const id = (awareness.getStates().get(client) as { user?: { id?: string } })?.user?.id;
      const label = id ? names.get(id) : undefined;
      if (label) name(label);
    }
  };
  awareness.on('change', moved);

  return {
    render(user: Record<string, unknown>): HTMLElement {
      const line = document.createElement('span');
      line.dataset.tint = String(user.color);
      line.className = 'relative -mx-px border-tint-ink border-l-2';
      const label = document.createElement('span');
      label.className =
        'absolute bottom-full left-0 select-none whitespace-nowrap rounded-full rounded-bl-none bg-tint-ink px-2 font-medium text-tiny text-white transition-opacity duration-move';
      label.textContent = String(user.name);
      line.append(label);
      names.set(String(user.id), label);
      name(label);
      return line;
    },
    selectionRender: (user: Record<string, unknown>) => ({
      nodeName: 'span',
      'data-tint': String(user.color),
      class: 'bg-tint-soft',
    }),
    destroy() {
      awareness.off('change', moved);
      for (const timer of timers.values()) clearTimeout(timer);
    },
  };
}
