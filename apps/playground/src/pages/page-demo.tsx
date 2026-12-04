import {
  AppShell,
  type BrumeAdapter,
  BrumeProvider,
  Button,
  createMemoryAdapter,
  toast,
  useBrume,
} from '@brume-ui/brume-react';
import { BrumePageView, createRegistry, RegistryProvider } from '@brume-ui/brume-renderer';
import { type MenuItem, SCHEMA_VERSION } from '@brume-ui/brume-schema';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '../settings';
import { DemoGuide } from './demo-guide';
import { createOrderDb, type OrderDb } from './grid-data';
import {
  buildPageDemo,
  createPageDemoState,
  PAGE_DEMO_TIMEOUT_MS,
  PAGE_DEMO_URL,
  type PageDemoState,
} from './page-demo-data';
import { createPageDemoResponder } from './page-demo-mock';

/** `PageDemoStat`, the `component` node of the demo page. */
function PageDemoStat({ label, value }: { label?: string; value?: string }) {
  return (
    <p data-testid="page-demo-stat">
      {label}：<strong>{value}</strong>
    </p>
  );
}

const MENU: MenuItem[] = [
  { title: '儀表板', icon: 'layout-dashboard', url: '/admin' },
  { title: '頁面元件總覽', icon: 'layout-grid', url: PAGE_DEMO_URL },
  { title: '設定', icon: 'settings', url: '/admin/settings' },
];

const pathOf = (url: string) => url.split(/[?#]/)[0];

interface Server {
  adapter: BrumeAdapter;
  /** The address the page is at right now (path, query and hash). */
  url: string;
  /** Counts reloads: the page is rebuilt from the server's memory when it changes. */
  version: number;
  /** Every adapter call so far, newest last: what the page asked its host to do. */
  log: string[];
}

/**
 * A fake server behind the page. The adapter records `visit`, `replaceUrl`, `reload` and every
 * request, so the demo can show that a tab switch only replaces the address.
 */
function usePageServer(db: OrderDb, state: PageDemoState, initialUrl: string): Server {
  const [url, setUrl] = useState(initialUrl);
  const [version, setVersion] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const note = useRef((line: string) => setLog((lines) => [...lines.slice(-49), line]));
  const adapter = useMemo<BrumeAdapter>(() => {
    const respond = createPageDemoResponder(db, state, (line) => note.current(line));
    const base = createMemoryAdapter(initialUrl, {
      respond: (req) => {
        note.current(`request ${req.method.toUpperCase()} ${req.url}`);
        return respond(req);
      },
    });
    return {
      ...base,
      visit(next, options) {
        if (pathOf(next) !== PAGE_DEMO_URL) {
          toast.info(`示範頁面不會離開此頁（前往 ${next}）`);
          return;
        }
        note.current(`visit ${next}`);
        base.visit(next, options);
        setUrl(next);
      },
      replaceUrl(next) {
        note.current(`replaceUrl ${next}`);
        base.replaceUrl?.(next);
        setUrl(next);
      },
      reload(options) {
        note.current('reload');
        base.reload(options);
        setVersion((v) => v + 1);
      },
    };
  }, [db, state, initialUrl]);
  // Keep the browser address in step (without a history entry), so a real reload reopens the demo
  // at the same Grid query and tab.
  useEffect(() => {
    window.history.replaceState(null, '', `#/page?at=${encodeURIComponent(url)}`);
  }, [url]);
  return { adapter, url, version, log };
}

function PageDemoBody({
  db,
  state,
  initialUrl,
  onReload,
}: {
  db: OrderDb;
  state: PageDemoState;
  initialUrl: string;
  onReload(url: string): void;
}) {
  const { locale } = useBrume();
  const { accent, menuPosition } = useSettings();
  const server = usePageServer(db, state, initialUrl);
  const registry = useMemo(
    () => createRegistry({ mode: 'vite', components: { PageDemoStat } }),
    [],
  );
  // Built from the Grid's query (not the tab hash) and the state a save may have changed, so the
  // forms keep their identity, and what their users typed, across unrelated renders.
  const query = server.url.split('#')[0] ?? server.url;
  // biome-ignore lint/correctness/useExhaustiveDependencies: version re-reads the mutable state
  const page = useMemo(() => buildPageDemo(query, db, state), [query, db, state, server.version]);
  return (
    <BrumeProvider adapter={server.adapter} locale={locale} requestTimeoutMs={PAGE_DEMO_TIMEOUT_MS}>
      <AppShell
        appName="Brume"
        menu={MENU}
        homeUrl="/admin"
        currentUrl={PAGE_DEMO_URL}
        user={{ name: 'Herb' }}
        breadcrumbs={[{ title: '首頁', url: '/admin' }, { title: '頁面元件總覽' }]}
        layout={{ menuPosition, accent, sidebarCollapsible: true, breadcrumbs: true }}
        logoutUrl="/admin/logout"
      >
        <DemoGuide featureId="page.widgets">
          <RegistryProvider registry={registry}>
            <BrumePageView envelope={{ schemaVersion: SCHEMA_VERSION, page }} />
          </RegistryProvider>
          <section className="pg-section" aria-label="頁面位址與請求">
            <h2>頁面位址與請求</h2>
            <p>
              目前位址：<code data-testid="page-demo-url">{server.url}</code>
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onReload(server.adapter.currentUrl())}
            >
              重新載入此頁
            </Button>
            <ol data-testid="page-demo-log" aria-label="請求紀錄">
              {server.log.map((line, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: an append-only log
                <li key={index}>{line}</li>
              ))}
            </ol>
          </section>
        </DemoGuide>
      </AppShell>
    </BrumeProvider>
  );
}

/** The address the demo starts at: `#/page?at=<path?query#hash>` opens it there (for a shared link). */
function startUrl(): string {
  const hash = window.location.hash;
  const query = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
  const at = new URLSearchParams(query).get('at');
  return at && pathOf(at) === PAGE_DEMO_URL ? at : PAGE_DEMO_URL;
}

/**
 * /#/page: a custom page with every node type and state. A reload keeps the server's memory and the
 * address (including the tab hash), like a browser reload does, and starts the page afresh.
 */
export function PageDemoPage() {
  const db = useMemo(() => createOrderDb(), []);
  const state = useMemo(() => createPageDemoState(), []);
  const [boot, setBoot] = useState({ generation: 0, url: startUrl() });
  return (
    <div data-testid="pg-page">
      <PageDemoBody
        key={boot.generation}
        db={db}
        state={state}
        initialUrl={boot.url}
        onReload={(url) => setBoot((b) => ({ generation: b.generation + 1, url }))}
      />
    </div>
  );
}
