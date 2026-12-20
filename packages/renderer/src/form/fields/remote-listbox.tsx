import { Button, DualListbox, type DualListboxProps, useBrume } from '@brume-ui/brume-react';
import type { OptionItem } from '@brume-ui/brume-schema';
import { useEffect, useState } from 'react';
import type { RemoteOptionsSource } from '../use-remote-options';

type Props = Omit<DualListboxProps, 'options' | 'remote'> & { source: RemoteOptionsSource };

// Reset both panes together when the parent row, dependencies or form lifetime changes.
export function RemoteListbox(props: Props) {
  const [owner, setOwner] = useState({ scope: props.source.scopeKey, revision: 0 });
  if (owner.scope !== props.source.scopeKey) {
    setOwner({ scope: props.source.scopeKey, revision: owner.revision + 1 });
    return null;
  }
  return <ScopedListbox key={owner.revision} {...props} />;
}

function ScopedListbox({ source, ...props }: Props) {
  const { t } = useBrume();
  const [search, setSearch] = useState({ q: '', page: 1, retry: 0 });
  const [items, setItems] = useState<OptionItem[]>([]);
  const [state, setState] = useState<'loading' | 'error' | 'more' | 'done'>('loading');
  const [labels, setLabels] = useState(new Map<string, OptionItem>());
  const [hydrated, setHydrated] = useState('');
  const [labelError, setLabelError] = useState(false);
  const [retryLabels, setRetryLabels] = useState(0);
  const selection = JSON.stringify(props.value);

  // biome-ignore lint/correctness/useExhaustiveDependencies: source lifetime is owned by the keyed parent.
  useEffect(() => {
    if (!source.enabled) return;
    let current = true;
    const timer = setTimeout(
      async () => {
        try {
          const response = await source.request({ q: search.q, page: search.page, perPage: 20 });
          if (!current) return;
          setItems((old) => {
            const next = new Map(old.map((o) => [o.value, o]));
            for (const option of response.data) next.set(option.value, option);
            return [...next.values()];
          });
          setState(response.pagination.hasMore ? 'more' : 'done');
        } catch {
          if (current) setState('error');
        }
      },
      search.page === 1 && search.q ? 220 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
      source.cancel('search');
    };
  }, [search, source.enabled]);

  // Hydrate independently of search so changing pages never discards a selected label.
  // biome-ignore lint/correctness/useExhaustiveDependencies: IDs and scope determine labels.
  useEffect(() => {
    if (!source.enabled) return;
    let current = true;
    setLabelError(false);
    async function hydrate() {
      const options = new Map<string, OptionItem>();
      try {
        for (let start = 0; start < props.value.length; start += 50) {
          const batch = await source.resolveLabels(props.value.slice(start, start + 50));
          if (!current) return;
          for (const option of batch) options.set(option.value, option);
        }
        if (current) {
          setLabels(options);
          setHydrated(selection);
        }
      } catch {
        if (current) setLabelError(true);
      }
    }
    void hydrate();
    return () => {
      current = false;
      source.cancel('labels');
    };
  }, [selection, source.enabled, retryLabels]);

  const options = new Map(items.map((o) => [o.value, o]));
  for (const value of props.value) {
    const resolved = labels.get(value) ?? options.get(value);
    options.set(
      value,
      resolved ?? {
        value,
        label:
          !labelError && source.enabled && hydrated !== selection
            ? t('common.loading')
            : t('combobox.unavailable', { value }),
      },
    );
  }
  const retry = (action: () => void) => (
    <div role="alert">
      {t('combobox.loadFailed')}{' '}
      <Button type="button" variant="ghost" size="sm" onClick={action}>
        {t('combobox.retry')}
      </Button>
    </div>
  );
  return (
    <DualListbox
      {...props}
      options={[...options.values()]}
      remote={{
        loading: state === 'loading' && source.enabled,
        onSearch(q) {
          setState('loading');
          setItems([]);
          setSearch({ q, page: 1, retry: 0 });
        },
        selectedFooter: labelError ? retry(() => setRetryLabels((n) => n + 1)) : null,
        footer:
          state === 'error' ? (
            retry(() => {
              setState('loading');
              setSearch({ ...search, retry: search.retry + 1 });
            })
          ) : state === 'more' || (state === 'loading' && items.length > 0) ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={props.disabled || state === 'loading'}
              onClick={() => {
                setState('loading');
                setSearch({ ...search, page: search.page + 1 });
              }}
            >
              {t(state === 'loading' ? 'common.loading' : 'combobox.loadMore')}
            </Button>
          ) : null,
      }}
    />
  );
}
