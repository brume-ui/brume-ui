import type { MenuItem } from '@brume-ui/brume-schema';
import { useEffect, useId, useState } from 'react';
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
}: {
  menu: MenuItem[];
  commands?: ShellCommand[];
}) {
  const { locale, adapter } = useBrume();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [buttons, setButtons] = useState<HTMLButtonElement[]>([]);
  const id = useId();
  const en = locale === 'en';
  const title = en
    ? 'Search pages and actions'
    : locale === 'zh-CN'
      ? '搜索页面与操作'
      : '搜尋頁面與操作';
  useEffect(() => {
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
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, []);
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
        aria-label={title}
        value={query}
        onChange={(e) => {
          setIndex(0);
          setQuery(e.target.value);
        }}
      />
      <div className="br:mt-2 br:grid br:max-h-[45vh] br:overflow-y-auto">
        {results.map((item, i) => (
          <button
            key={item.key}
            id={id + i}
            type="button"
            className="br:rounded-input br:px-3 br:py-2 br:text-left br:text-sm br:hover:bg-surface-canvas br:aria-current:bg-surface-selected br:aria-current:text-accent-tint-text"
            aria-current={i === index ? 'true' : undefined}
            onFocus={() => setIndex(i)}
            onClick={() => choose(item)}
          >
            {item.title}
          </button>
        ))}
        {!results.length && (
          <p role="status">
            {en ? 'No results' : locale === 'zh-CN' ? '没有匹配项' : '沒有符合的項目'}
          </p>
        )}
      </div>
    </Dialog>
  );
}
