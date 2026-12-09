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
import { useMemo, useRef, useState } from 'react';
import { useSettings } from '../settings';
import { DemoGuide, useDemoExample } from './demo-guide';
import {
  buildStepFormPage,
  respondStepForm,
  STEP_EXAMPLES,
  STEP_FORM_URL,
  type StepExample,
} from './step-form-data';

const registry = createRegistry({ mode: 'vite' });

const MENU: MenuItem[] = [
  { title: '儀表板', icon: 'layout-dashboard', url: '/admin' },
  { title: '合作申請', icon: 'file-text', url: STEP_FORM_URL },
];

const LABELS: Record<StepExample, string> = {
  'form.steps': '新增（分步）',
  'form.steps.edit': '修改（每一步都能儲存）',
  'form.drafts': '有草稿的新增頁',
};

function StepFormBody({ example, onRemount }: { example: StepExample; onRemount(): void }) {
  const { locale } = useBrume();
  const { accent, menuPosition } = useSettings();
  const [log, setLog] = useState<string[]>([]);
  const note = useRef((line: string) => setLog((lines) => [...lines.slice(-79), line]));
  const adapter = useMemo<BrumeAdapter>(() => {
    const base = createMemoryAdapter(STEP_FORM_URL, {
      respond: (req) => {
        const body = req.body && typeof req.body === 'object' ? req.body : {};
        // Step and draft requests name their step; the submit lists the value keys it sent.
        const detail =
          'step' in body
            ? ` step=${String((body as { step: unknown }).step)}`
            : 'after' in body && 'values' in body
              ? ` values=${Object.keys((body as { values: object }).values)
                  .sort()
                  .join(', ')}`
              : '';
        note.current(`request ${req.method.toUpperCase()} ${req.url}${detail}`);
        return respondStepForm(req);
      },
    });
    return {
      ...base,
      visit(next, options) {
        const before = base.calls.length;
        base.visit(next, options);
        // The demo never leaves: a visit the form allows is noted and the form starts afresh.
        if (base.calls.length > before) {
          note.current(`visit ${next}`);
          toast.info(`示範頁面不會離開此頁（前往 ${next}）`);
          onRemount();
        }
      },
    };
  }, [onRemount]);
  const page = useMemo(() => buildStepFormPage(example), [example]);
  return (
    <BrumeProvider adapter={adapter} locale={locale}>
      <AppShell
        appName="Brume"
        menu={MENU}
        homeUrl="/admin"
        currentUrl={STEP_FORM_URL}
        user={{ name: 'Herb' }}
        breadcrumbs={[{ title: '首頁', url: '/admin' }, { title: '合作申請' }]}
        layout={{ menuPosition, accent, sidebarCollapsible: true, breadcrumbs: true }}
        logoutUrl="/admin/logout"
      >
        <DemoGuide featureId={example}>
          <nav className="pg-section pg-row" aria-label="分步表單範例">
            {STEP_EXAMPLES.map((id) => (
              <a
                key={id}
                href={`#/step-form?example=${id}`}
                aria-current={id === example ? 'page' : undefined}
                style={{
                  color: 'var(--br-accent)',
                  fontWeight: id === example ? 700 : 400,
                  textDecoration: id === example ? 'underline' : 'none',
                }}
              >
                {LABELS[id]}
              </a>
            ))}
          </nav>
          <RegistryProvider registry={registry}>
            <BrumePageView envelope={{ schemaVersion: SCHEMA_VERSION, page }} />
          </RegistryProvider>
          <section className="pg-section" aria-label="請求紀錄">
            <h2>請求紀錄</h2>
            <Button variant="outline" size="sm" onClick={onRemount}>
              重新載入此頁
            </Button>
            <ol data-testid="step-form-log" aria-label="請求紀錄">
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
 * /#/step-form: a 合作申請 form in steps with drafts. `?example=form.steps.edit` opens the edit page
 * (every step reachable, the submit button on each); `?example=form.drafts` opens a create page
 * that has a saved draft to resume or discard. The fake server answers in the page.
 */
export function StepFormPage() {
  const example = useDemoExample(STEP_EXAMPLES, 'form.steps') as StepExample;
  const [generation, setGeneration] = useState(0);
  const remount = useMemo(() => () => setGeneration((value) => value + 1), []);
  return (
    <div data-testid="pg-step-form">
      <StepFormBody key={`${example}-${generation}`} example={example} onRemount={remount} />
    </div>
  );
}
