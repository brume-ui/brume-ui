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
import { buildMetricsPage, METRICS_URL } from './metrics-data';
import { createMetricsResponder } from './metrics-mock';

const registry = createRegistry({ mode: 'vite' });
const pathOf = (url: string) => url.split(/[?#]/)[0];

const MENU: MenuItem[] = [
  { title: '儀表板', icon: 'layout-dashboard', url: '/admin' },
  { title: '統計卡片', icon: 'chart-column', url: METRICS_URL },
];

/** The address the demo starts at: `#/metrics?at=<path?query#hash>` opens it there. */
function startUrl(): string {
  const hash = window.location.hash;
  const query = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
  const at = new URLSearchParams(query).get('at');
  return at && pathOf(at) === METRICS_URL ? at : METRICS_URL;
}

function MetricsBody({ initialUrl, onRemount }: { initialUrl: string; onRemount(): void }) {
  const { locale } = useBrume();
  const { accent, menuPosition } = useSettings();
  const respond = useMemo(() => createMetricsResponder(), []);
  const [url, setUrl] = useState(initialUrl);
  const [log, setLog] = useState<string[]>([]);
  const note = useRef((line: string) => setLog((lines) => [...lines.slice(-79), line]));
  const adapter = useMemo<BrumeAdapter>(() => {
    const base = createMemoryAdapter(initialUrl, {
      respond: (req) => {
        note.current(`request ${req.method.toUpperCase()} ${req.url}`);
        return respond(req);
      },
    });
    return {
      ...base,
      visit(next, options) {
        note.current(`visit ${next}`);
        if (pathOf(next) !== METRICS_URL) {
          toast.info(`示範頁面不會離開此頁（前往 ${next}）`);
          return;
        }
        base.visit(next, options);
        setUrl(next);
      },
      replaceUrl(next) {
        note.current(`replaceUrl ${next}`);
        base.replaceUrl?.(next);
        setUrl(next);
      },
    };
  }, [initialUrl, respond]);
  useEffect(() => {
    window.history.replaceState(null, '', `#/metrics?at=${encodeURIComponent(url)}`);
  }, [url]);
  const query = url.split('#')[0] ?? url;
  // The `broken` card's closure throws on the first load only; later builds answer it with data.
  const served = useRef(false);
  const page = useMemo(() => {
    const built = buildMetricsPage(query, { firstLoad: !served.current });
    served.current = true;
    return built;
  }, [query]);
  return (
    <BrumeProvider adapter={adapter} locale={locale}>
      <AppShell
        appName="Brume"
        menu={MENU}
        homeUrl="/admin"
        currentUrl={METRICS_URL}
        user={{ name: 'Herb' }}
        breadcrumbs={[{ title: '首頁', url: '/admin' }, { title: '統計卡片' }]}
        layout={{ menuPosition, accent, sidebarCollapsible: true, breadcrumbs: true }}
        logoutUrl="/admin/logout"
      >
        <DemoGuide featureId="metrics.cards">
          <RegistryProvider registry={registry}>
            <BrumePageView envelope={{ schemaVersion: SCHEMA_VERSION, page }} />
          </RegistryProvider>
          <section className="pg-section" aria-label="頁面位址與請求">
            <h2>頁面位址與請求</h2>
            <p>
              目前位址：<code data-testid="metrics-url">{url}</code>
            </p>
            <Button variant="outline" size="sm" onClick={onRemount}>
              重新載入此頁
            </Button>
            <ol data-testid="metrics-log" aria-label="請求紀錄">
              {log.map((line, index) => (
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

/**
 * /#/metrics: a custom page of metric cards declared on the server (every kind, three with a range
 * switch, an error card, a hand-written markup card) next to an embedded Grid. 重新載入此頁 mounts
 * the page again at the address it is at; the browser address follows the demo's, so a real reload
 * reopens it there with the cards at the ranges the address asks.
 */
export function MetricsPage() {
  const [boot, setBoot] = useState(() => ({ generation: 0, url: startUrl() }));
  return (
    <div data-testid="pg-metrics">
      <MetricsBody
        key={boot.generation}
        initialUrl={boot.url}
        onRemount={() => setBoot((b) => ({ generation: b.generation + 1, url: startUrl() }))}
      />
    </div>
  );
}
