import { Check, ChevronDown, CircleAlert } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { cn } from '../cn';
import { useBrume } from '../provider';
import { FOCUS_RING } from './focus';

export interface StepperStep {
  key: string;
  title: string;
  state: 'done' | 'current' | 'upcoming' | 'error';
  /** A reachable step is a button; any other is plain text with `aria-disabled`. */
  reachable: boolean;
  /**
   * The step has errors. Unlike `state: 'error'` it keeps the position, so a step can be both
   * current and errored.
   */
  error?: boolean;
}

export interface StepperProps {
  steps: StepperStep[];
  onSelect(key: string): void;
  id?: string;
}

const DOT_BASE =
  'br:inline-flex br:size-6 br:shrink-0 br:items-center br:justify-center br:rounded-full br:border br:text-xs br:font-semibold br:tabular-nums';
const DOT: Record<StepperStep['state'], string> = {
  done: 'br:border-transparent br:bg-accent-tint br:text-accent-tint-text',
  current: 'br:border-transparent br:bg-accent br:text-text-on-accent',
  upcoming: 'br:border-border br:bg-surface br:text-text-muted',
  error: 'br:border-danger br:bg-surface br:text-danger',
};
const TITLE: Record<StepperStep['state'], string> = {
  done: 'br:text-text',
  current: 'br:font-semibold br:text-text',
  upcoming: 'br:text-text-muted',
  error: 'br:text-danger',
};

const hasError = (step: StepperStep) => step.error === true || step.state === 'error';

/** The current step stays filled when it has errors, so it still reads as the current one. */
const CURRENT_ERROR = 'br:border-transparent br:bg-danger br:text-text-on-accent';

function Dot({ step, index }: { step: StepperStep; index: number }) {
  const error = hasError(step);
  return (
    <span
      aria-hidden="true"
      className={cn(
        DOT_BASE,
        error && step.state === 'current' ? CURRENT_ERROR : DOT[error ? 'error' : step.state],
      )}
    >
      {error ? (
        <CircleAlert className="br:size-3.5" />
      ) : step.state === 'done' ? (
        <Check className="br:size-3.5" />
      ) : (
        index + 1
      )}
    </span>
  );
}

function StepContent({ step, index }: { step: StepperStep; index: number }) {
  const { t } = useBrume();
  return (
    <>
      <Dot step={step} index={index} />
      <span
        className={cn(
          'br:text-sm',
          TITLE[step.state],
          hasError(step) && step.state !== 'error' && TITLE.error,
        )}
      >
        {step.title}
      </span>
      {hasError(step) ? <span className="br:sr-only">{t('common.hasError')}</span> : null}
    </>
  );
}

function StepItem({
  step,
  index,
  onSelect,
}: {
  step: StepperStep;
  index: number;
  onSelect(key: string): void;
}) {
  const current = step.state === 'current' ? 'step' : undefined;
  const row = 'br:flex br:items-center br:gap-2 br:rounded-input br:px-2 br:py-1.5';
  return (
    <li
      data-state={step.state}
      data-error={hasError(step) ? 'true' : undefined}
      className="br:min-w-0"
    >
      {step.reachable ? (
        <button
          type="button"
          aria-current={current}
          onClick={() => onSelect(step.key)}
          className={cn(
            row,
            'br:w-full br:text-start br:transition-colors br:duration-fast br:ease-out br:hover:bg-surface-canvas',
            FOCUS_RING,
          )}
        >
          <StepContent step={step} index={index} />
        </button>
      ) : (
        <span aria-disabled="true" aria-current={current} className={row}>
          <StepContent step={step} index={index} />
        </span>
      )}
    </li>
  );
}

function renderItems(steps: StepperStep[], onSelect: (key: string) => void): ReactNode {
  return steps.map((step, index) => (
    <StepItem key={step.key} step={step} index={index} onSelect={onSelect} />
  ));
}

/**
 * The step indicator of a step form. From `sm` up it is a row of steps; below that it is one
 * line, 「第 2／4 步：公司資料」, that opens a list of every step. Both behave the same way.
 */
export function Stepper({ steps, onSelect, id }: StepperProps) {
  const { t } = useBrume();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const found = steps.findIndex((step) => step.state === 'current');
  const at = Math.max(found, 0);
  const title = steps[at]?.title ?? '';
  const anyError = steps.some(hasError);

  return (
    <div id={id} className="br:min-w-0">
      <ol
        aria-label={t('steps.label')}
        className="br:max-sm:hidden br:sm:flex br:flex-wrap br:items-center br:gap-x-2 br:gap-y-1"
      >
        {renderItems(steps, onSelect)}
      </ol>
      <div className="br:sm:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          onClick={() => setOpen((v) => !v)}
          className={cn(
            'br:flex br:w-full br:items-center br:justify-between br:gap-2 br:rounded-input br:border br:border-border br:bg-surface br:px-3 br:py-2 br:text-sm br:font-semibold br:text-text',
            FOCUS_RING,
          )}
        >
          <span className="br:flex br:min-w-0 br:items-center br:gap-2">
            {anyError && !open ? (
              <CircleAlert
                data-step-error
                aria-hidden="true"
                className="br:size-4 br:shrink-0 br:text-danger"
              />
            ) : null}
            <span>
              {t('steps.compact', { current: at + 1, total: steps.length, title })}
              {anyError && !open ? (
                <span className="br:sr-only">{t('common.hasError')}</span>
              ) : null}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'br:size-4 br:shrink-0 br:text-text-muted br:transition-transform br:duration-fast br:motion-reduce:transition-none',
              open && 'br:rotate-180',
            )}
          />
        </button>
        {open ? (
          <ol
            id={listId}
            aria-label={t('steps.label')}
            className="br:mt-1 br:grid br:gap-0.5 br:rounded-input br:border br:border-border br:bg-surface br:p-1"
          >
            {renderItems(steps, (key) => {
              setOpen(false);
              onSelect(key);
            })}
          </ol>
        ) : null}
      </div>
    </div>
  );
}
