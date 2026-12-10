import { failureMessage, type StepperStep, toast, useBrume } from '@brume-ui/brume-react';
import type { ErrorResponse, FormDef, StepRequest } from '@brume-ui/brume-schema';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { isPathWithin } from './errors';
import { sectionErrorKeys } from './form-view';
import { stepRoots, visibleSections, withoutHiddenSteps } from './steps';
import { submitValues } from './structural';
import { clientErrorScope, fieldClientErrors } from './traversal';
import type { FormApi } from './use-form-state';

export type StepMove = 'next' | 'previous' | 'go';

export interface StepsOptions {
  /** POST `StepRequest` here before moving on; without it only the client rules run. */
  stepUrl?: string;
  /** After every move made by the user (not by an error jump or a resume). */
  onMove?(key: string, how: StepMove): void;
  /**
   * The step failed its rules (client, or the server's 422). Only then is there an error to show,
   * and only within `roots`; a toast-worthy failure (5xx, network, pending upload) never moves focus.
   */
  onInvalid?(roots: string[]): void;
}

export interface Steps {
  steps: StepperStep[];
  current: string;
  go(key: string): void;
  next(): Promise<boolean>;
  previous(): void;
  isLast: boolean;
  isFirst: boolean;
  /** 下一步 is waiting for the server. */
  checking: boolean;
  /** Shows a step without a check or a move callback (an error elsewhere, a resumed draft). */
  show(key: string): void;
  /** Shows a resumed draft's step; the steps before it count as done. */
  restore(key: string): void;
}

/**
 * The state of a step form: which step shows, which are done, and where the user may go. In create
 * mode the stepper only goes back; 下一步 is the only way forward. In edit mode the record is
 * already complete, so every step is reachable.
 */
export function useSteps(
  form: FormDef,
  api: FormApi,
  mode: 'create' | 'edit',
  options: StepsOptions = {},
): Steps {
  const { adapter, t } = useBrume();
  const visible = visibleSections(form, api);
  const [state, setState] = useState(() => ({
    current: visible[0]?.key ?? '',
    done: new Set<string>(),
  }));
  const [checking, setChecking] = useState(false);
  // A step hidden after the fact (its condition flipped) falls back to the first step.
  const current = visible.some((section) => section.key === state.current)
    ? state.current
    : (visible[0]?.key ?? '');
  const index = visible.findIndex((section) => section.key === current);
  const errors = sectionErrorKeys(form, api.errors);
  const steps: StepperStep[] = visible.map((section, i) => ({
    key: section.key,
    title: section.title,
    state: section.key === current ? 'current' : state.done.has(section.key) ? 'done' : 'upcoming',
    reachable: mode === 'edit' || i <= index,
    error: errors.has(section.key),
  }));
  const latest = useRef({ api, form, options, current, steps });
  latest.current = { api, form, options, current, steps };
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const move = (key: string, markDone?: string) =>
    flushSync(() =>
      setState((previous) => ({
        current: key,
        done: markDone ? new Set(previous.done).add(markDone) : previous.done,
      })),
    );

  async function next(): Promise<boolean> {
    const { api, form, options, current } = latest.current;
    const sections = visibleSections(form, api);
    const at = sections.findIndex((section) => section.key === current);
    const section = sections[at];
    if (busy.current || !section || at === sections.length - 1) return false;
    if (api.pendingUploads) {
      toast.info(t('form.pendingUploads'));
      return false;
    }
    const roots = stepRoots(section);
    const owned = (path: string) => roots.some((root) => isPathWithin(path, root));
    flushSync(() => {
      for (const field of api.fields) if (owned(field.path)) api.touch(field.path);
    });
    // Client rules only: a stale server error is the server's to clear on the next check.
    const fields = api.fields.filter((field) => owned(field.path));
    if (
      !fields.every(
        (field) => field.ready && (!field.active || fieldClientErrors(field).length === 0),
      )
    ) {
      // Focus what blocked: a client rule of this step, not an earlier stale server error.
      options.onInvalid?.(clientErrorScope(fields) ?? roots);
      return false;
    }
    if (options.stepUrl) {
      busy.current = true;
      setChecking(true);
      const { stateId, resetVersion } = api;
      const relevant = () =>
        mounted.current &&
        latest.current.api.stateId === stateId &&
        latest.current.api.resetVersion === resetVersion &&
        latest.current.current === section.key;
      try {
        const body: StepRequest = {
          values: withoutHiddenSteps(form, api, submitValues(api.fields, api.values)),
          step: section.key,
        };
        const res = await adapter.request<ErrorResponse | null>({
          method: 'post',
          url: options.stepUrl,
          body,
        });
        if (!relevant()) return false;
        const live = latest.current.api;
        if (res.status === 422) {
          const errors = (res.data as ErrorResponse | null)?.errors ?? {};
          // Re-enable the controls in the same commit: a browser ignores focus() inside the
          // disabled, inert fieldset that stays while `checking` is true.
          busy.current = false;
          flushSync(() => {
            if (live.replaceServerErrors) live.replaceServerErrors(roots, errors);
            else live.setServerErrors(errors);
            setChecking(false);
          });
          latest.current.options.onInvalid?.(roots);
          return false;
        }
        if (res.status < 200 || res.status >= 300) {
          toast.error(failureMessage(res, t));
          return false;
        }
        flushSync(() => live.replaceServerErrors?.(roots, {}));
      } catch {
        if (relevant()) toast.error(t('http.networkError'));
        return false;
      } finally {
        busy.current = false;
        if (mounted.current) setChecking(false);
      }
    }
    // The condition of a later step may have changed with this step's values.
    const after = visibleSections(latest.current.form, latest.current.api);
    const target = after[after.findIndex((item) => item.key === section.key) + 1];
    if (!target) return false;
    move(target.key, section.key);
    latest.current.options.onMove?.(target.key, 'next');
    return true;
  }

  function previous() {
    const { steps, current, options } = latest.current;
    const at = steps.findIndex((step) => step.key === current);
    const target = steps[at - 1];
    if (!target || busy.current) return;
    move(target.key);
    options.onMove?.(target.key, 'previous');
  }

  function go(key: string) {
    const { steps, current, options } = latest.current;
    const target = steps.find((step) => step.key === key);
    if (!target?.reachable || key === current || busy.current) return;
    move(key);
    options.onMove?.(key, 'go');
  }

  function show(key: string) {
    if (latest.current.steps.some((step) => step.key === key)) move(key);
  }

  function restore(key: string) {
    const { form, api } = latest.current;
    const sections = visibleSections(form, api);
    const at = sections.findIndex((section) => section.key === key);
    if (at < 0) return;
    flushSync(() =>
      setState((previous) => ({
        current: key,
        done: new Set([...previous.done, ...sections.slice(0, at).map((section) => section.key)]),
      })),
    );
  }

  return {
    steps,
    current,
    go,
    next,
    previous,
    isLast: index === visible.length - 1,
    isFirst: index <= 0,
    checking,
    show,
    restore,
  };
}
