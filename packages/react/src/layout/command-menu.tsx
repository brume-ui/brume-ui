import type { MenuItem } from '@brume-ui/brume-schema';
import { type RefObject, useEffect, useId, useState } from 'react';
import { Dialog } from '../components/dialog';
import { TextInput } from '../components/text-input';
import { useBrume } from '../provider';
import { flattenMenu } from './menu-utils';

export interface ShellCommand {
  key: string;
  title: string;
  run(): void;
}

export function CommandMenu({
  menu,
  commands = [],
  openRef,
}: {
  menu: MenuItem[];
  commands?: ShellCommand[];
  /** Receives the function that opens the menu, for a visible trigger (the shell's header button). */
  openRef?: RefObject<(() => void) | null>;
}) {
  const { t, adapter } = useBrume();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [buttons, setButtons] = useState<HTMLButtonElement[]>([]);
  const id = useId();
  const title = t('command.title');
  useEffect(() => {
    function show() {
      setButtons(
        Array.from(
          document.querySelectorAll<HTMLButtonElement>(
            '#brume-main :is(header,[data-brume-toolbar]) button:not(:disabled):not([role])',
          ),
        ).filter(
          (b) => b.getClientRects().length > 0 && b.textContent?.trim() && b.type === 'button',
        ),
      );
      setQuery('');
      setIndex(0);
      setOpen(true);
    }
    function keydown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.altKey ||
        event.shiftKey ||
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== 'k'
      )
        return;
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      event.preventDefault();
      show();
    }
    if (openRef) openRef.current = show;
    document.addEventListener('keydown', keydown);
    return () => {
      if (openRef) openRef.current = null;
      document.removeEventListener('keydown', keydown);
    };
  }, [openRef]);
  if (!open) return null;
  const pages = flattenMenu(menu).flatMap((item, position) => {
    const url = item.url;
    return url
      ? [{ key: `page:${position}:${url}`, title: item.title, run: () => adapter.visit(url) }]
      : [];
  });
  const actions = buttons.map((button, i) => ({
    key: `button:${i}`,
    title: button.textContent?.trim() ?? '',
    run: () => {
      if (button.isConnected && !button.disabled) button.click();
    },
  }));
  const results = [...pages, ...commands, ...actions].filter((x) =>
    x.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const active = results[index];
  function choose(item: ShellCommand) {
    setOpen(false);
    requestAnimationFrame(() => item.run());
  }
  return (
    <Dialog
      title={title}
      open={open}
      onOpenChange={setOpen}
      onKeyDown={(e) => {
        if (!(e.target instanceof HTMLInputElement) || e.nativeEvent.isComposing || !results.length)
          return;
        if (e.key === 'Enter' && active) {
          e.preventDefault();
          choose(active);
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
          setIndex(next);
          document.getElementById(id + next)?.scrollIntoView?.({ block: 'nearest' });
        }
      }}
    >
      <TextInput
        type="search"
        role="combobox"
        aria-expanded="true"
        aria-controls={`${id}list`}
        aria-autocomplete="list"
        aria-activedescendant={active ? id + index : undefined}
        aria-label={title}
        value={query}
        onChange={(e) => {
          setIndex(0);
          setQuery(e.target.value);
        }}
      />
      <div
        id={`${id}list`}
        role="listbox"
        aria-label={title}
        className="br:mt-2 br:grid br:max-h-[45vh] br:overflow-y-auto"
      >
        {results.map((item, i) => (
          // biome-ignore lint/a11y/useFocusableInteractive: aria-activedescendant pattern; the input keeps focus and handles keys.
          // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard selection is the input's Enter.
          <div
            key={item.key}
            id={id + i}
            role="option"
            className="br:cursor-default br:rounded-input br:px-3 br:py-2 br:text-left br:text-sm br:select-none br:hover:bg-surface-canvas br:aria-selected:bg-surface-selected br:aria-selected:text-accent-tint-text"
            aria-selected={i === index}
            onClick={() => choose(item)}
          >
            {item.title}
          </div>
        ))}
      </div>
      {!results.length && <p role="status">{t('command.empty')}</p>}
    </Dialog>
  );
}
