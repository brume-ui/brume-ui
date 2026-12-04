import {
  AppShell,
  type BrumeAdapter,
  BrumeProvider,
  Button,
  createMemoryAdapter,
  type DataColumn,
  DataTable,
  type HttpRequest,
  type HttpResponse,
  toast,
  useBrume,
} from '@brume-ui/brume-react';
import { BrumePageView, createRegistry, RegistryProvider } from '@brume-ui/brume-renderer';
import { type BrumePage, type MenuItem, SCHEMA_VERSION } from '@brume-ui/brume-schema';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '../settings';
import { DemoGuide } from './demo-guide';
import {
  buildLayoutPage,
  buildToolsPage,
  buildUnsafePage,
  createLayoutDb,
  createToolsDb,
  LAYOUT_URL,
  TOOLS_PAGE_URL,
  UNSAFE_URL,
} from './list-tools-data';
import {
  createLayoutResponder,
  createToolsResponder,
  createUnsafeResponder,
} from './list-tools-mock';
import { Page, Section } from './page';

const registry = createRegistry({ mode: 'vite' });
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
 * A fake server behind one demo. The adapter records `visit`, `replaceUrl`, `reload` and every
 * request; a visit to another path is logged and shown as a toast instead of leaving the demo.
 */
function useDemoServer(
  home: string,
  initialUrl: string,
  respond: (req: HttpRequest) => Promise<HttpResponse>,
): Server {
  const [url, setUrl] = useState(initialUrl);
  const [version, setVersion] = useState(0);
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
        if (pathOf(next) !== home) {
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
      reload(options) {
        note.current('reload');
        base.reload(options);
        setVersion((v) => v + 1);
      },
    };
  }, [home, initialUrl, respond]);
  return { adapter, url, version, log };
}

function RequestLog({ server, onRemount }: { server: Server; onRemount?(url: string): void }) {
  return (
    <section className="pg-section" aria-label="頁面位址與請求">
      <h2>頁面位址與請求</h2>
      <p>
        目前位址：<code data-testid="list-tools-url">{server.url}</code>
      </p>
      {onRemount ? (
        <Button variant="outline" size="sm" onClick={() => onRemount(server.adapter.currentUrl())}>
          重新載入此頁
        </Button>
      ) : null}
      <ol data-testid="list-tools-log" aria-label="請求紀錄">
        {server.log.map((line, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: an append-only log
          <li key={index}>{line}</li>
        ))}
      </ol>
    </section>
  );
}

/** The address a demo starts at: `#/<route>?at=<path?query#hash>` opens it there. */
function startUrl(home: string): string {
  const hash = window.location.hash;
  const query = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
  const at = new URLSearchParams(query).get('at');
  return at && pathOf(at) === home ? at : home;
}

// ─── #/list-tools ─────────────────────────────────────────────────────────

const MENU: MenuItem[] = [
  { title: '儀表板', icon: 'layout-dashboard', url: '/admin' },
  { title: '列表工具', icon: 'list', url: TOOLS_PAGE_URL },
];

function ToolsBody({
  initialUrl,
  onRemount,
}: {
  initialUrl: string;
  onRemount(url: string): void;
}) {
  const { locale } = useBrume();
  const { accent, menuPosition } = useSettings();
  const db = useMemo(() => createToolsDb(), []);
  const respond = useMemo(() => createToolsResponder(db), [db]);
  const server = useDemoServer(TOOLS_PAGE_URL, initialUrl, respond);
  useEffect(() => {
    window.history.replaceState(null, '', `#/list-tools?at=${encodeURIComponent(server.url)}`);
  }, [server.url]);
  const query = server.url.split('#')[0] ?? server.url;
  // biome-ignore lint/correctness/useExhaustiveDependencies: version re-reads the mutable memory
  const page = useMemo(() => buildToolsPage(query, db), [query, db, server.version]);
  return (
    <BrumeProvider adapter={server.adapter} locale={locale}>
      <AppShell
        appName="Brume"
        menu={MENU}
        homeUrl="/admin"
        currentUrl={TOOLS_PAGE_URL}
        user={{ name: 'Herb' }}
        breadcrumbs={[{ title: '首頁', url: '/admin' }, { title: '列表工具' }]}
        layout={{ menuPosition, accent, sidebarCollapsible: true, breadcrumbs: true }}
        logoutUrl="/admin/logout"
      >
        <DemoGuide featureId="list-tools.toolbar">
          <RegistryProvider registry={registry}>
            <BrumePageView envelope={{ schemaVersion: SCHEMA_VERSION, page }} />
          </RegistryProvider>
          <RequestLog server={server} onRemount={onRemount} />
        </DemoGuide>
      </AppShell>
    </BrumeProvider>
  );
}

/**
 * /#/list-tools: a custom page whose embedded Grid (second tab) carries every toolbar node and row
 * tool kind. The fake server keeps its memory for the visit; 重新載入此頁 remounts the page at the
 * same address, and the browser address follows the demo's, so a real reload reopens it there.
 */
export function ListToolsPage() {
  const [boot, setBoot] = useState({ generation: 0, url: startUrl(TOOLS_PAGE_URL) });
  return (
    <div data-testid="pg-list-tools">
      <ToolsBody
        key={boot.generation}
        initialUrl={boot.url}
        onRemount={(url) => setBoot((b) => ({ generation: b.generation + 1, url }))}
      />
    </div>
  );
}

// ─── #/list-layout ────────────────────────────────────────────────────────

/** A list page behind its own fake server, inside the playground page. */
function ListDemo({
  home,
  build,
  respond,
  testId,
}: {
  home: string;
  build(url: string): BrumePage;
  respond: (req: HttpRequest) => Promise<HttpResponse>;
  testId: string;
}) {
  const { locale } = useBrume();
  const server = useDemoServer(home, home, respond);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version re-reads the mutable memory
  const page = useMemo(() => build(server.url), [build, server.url, server.version]);
  return (
    <BrumeProvider adapter={server.adapter} locale={locale}>
      <RegistryProvider registry={registry}>
        <section data-testid={testId} style={{ minWidth: 0 }}>
          <BrumePageView envelope={{ schemaVersion: SCHEMA_VERSION, page }} />
        </section>
      </RegistryProvider>
      <RequestLog server={server} />
    </BrumeProvider>
  );
}

interface StateRow {
  id: string;
}
/** The same layout straight on brume-react's DataTable, for the two states a Grid cannot show here. */
const STATE_COLUMNS: DataColumn<StateRow>[] = [
  { key: 'no', header: '單號', width: '6.5rem', fixed: 'left' },
  { key: 'name', header: '品名', width: '9rem', fixed: 'left' },
  { key: 'subtotal', header: '小計', width: '7rem', numeric: true },
  { key: 'total', header: '總計', width: '7rem', numeric: true },
  { key: 'receiver', header: '收件人姓名', width: '7rem' },
  { key: 'phone', header: '電話', width: '8rem' },
  { key: 'address', header: '地址', width: '16rem' },
  { key: 'status', header: '狀態', width: '6rem', fixed: 'right' },
];
const STATE_GROUPS = [
  { label: '金額', keys: ['subtotal', 'total'] },
  { label: '收件人', keys: ['receiver', 'phone', 'address'] },
];

function StateTable({ caption, loading }: { caption: string; loading?: boolean }) {
  return (
    <div data-testid={loading ? 'layout-loading' : 'layout-empty'}>
      <DataTable<StateRow>
        caption={caption}
        columns={STATE_COLUMNS}
        columnGroups={STATE_GROUPS}
        rows={[]}
        getRowId={(row) => row.id}
        loading={loading}
        rowActions={() => null}
        empty={{ title: '沒有出貨單', description: '新增出貨單後會顯示在這裡。' }}
      />
    </div>
  );
}

/** /#/list-layout: fixed columns and column groups with every other Grid feature at once. */
export function ListLayoutPage() {
  const [resets, setResets] = useState(0);
  const db = useMemo(() => {
    void resets;
    return createLayoutDb();
  }, [resets]);
  const respond = useMemo(() => createLayoutResponder(db), [db]);
  const build = useMemo(() => (url: string) => buildLayoutPage(url, db), [db]);
  return (
    <Page
      name="list-layout"
      title="Grid · 固定欄與複合表頭"
      lead="橫向捲動時前兩欄與狀態欄固定；金額與收件人各自成組。資料只在目前頁面記憶體。"
    >
      <Button variant="secondary" onClick={() => setResets((value) => value + 1)}>
        重設資料
      </Button>
      <DemoGuide featureId="list-tools.layout">
        <ListDemo
          key={resets}
          home={LAYOUT_URL}
          build={build}
          respond={respond}
          testId="layout-grid"
        />
        <Section title="載入中與沒有資料">
          <StateTable caption="出貨單（載入中）" loading />
          <StateTable caption="出貨單（沒有資料）" />
        </Section>
      </DemoGuide>
    </Page>
  );
}

// ─── #/list-unsafe ────────────────────────────────────────────────────────

const buildUnsafe = () => buildUnsafePage();

/** /#/list-unsafe: a hand-written schema whose markup stays text and whose unsafe URLs go nowhere. */
export function ListUnsafePage() {
  const respond = useMemo(() => createUnsafeResponder(), []);
  return (
    <Page
      name="list-unsafe"
      title="Grid · 不安全的字串與網址"
      lead="手寫的 schema：標籤裡的標記只當文字，不安全的網址不會變成連結，也不會發出請求。"
    >
      <DemoGuide featureId="list-tools.unsafe">
        <ListDemo home={UNSAFE_URL} build={buildUnsafe} respond={respond} testId="unsafe-grid" />
      </DemoGuide>
    </Page>
  );
}
