import { failureMessage, toast, useBrume, useConfirm } from '@brume-ui/brume-react';
import type {
  DraftSaveRequest,
  DraftSaveResponse,
  ErrorResponse,
  FormDraft,
  FormPage,
} from '@brume-ui/brume-schema';
import { useEffect, useRef, useState } from 'react';
import { draftTime } from './draft-banner';
import { submitValues } from './structural';
import type { UploadMeta } from './upload-meta';
import type { FormApi } from './use-form-state';

export interface Draft {
  /**
   * 存草稿: refused (with the pending-uploads note) while an upload is in progress, and asks before replacing the
   * draft the page arrived with.
   */
  save(step: string): Promise<void>;
  /**
   * The save after a passed 下一步: skipped while the page's draft is pending (the banner is up), while a draft request
   * is in flight, and when nothing changed since the baseline (the page's values or the last saved ones).
   */
  autosave(step: string): Promise<void>;
  discard(): Promise<void>;
  /** Loads the draft into the form and returns its step. */
  resume(): string;
  /** The draft the page arrived with, until it is resumed or discarded. */
  pending: FormDraft | null;
  saving: boolean;
  /** A save or discard is in flight; 存草稿 shows disabled rather than dropping the click. */
  busy: boolean;
  /** Token metadata for upload values; provide it with `UploadMetaContext`. */
  uploads: UploadMeta;
  /** Whether these exact values were the last ones saved (the dirty guard's baseline). */
  isSaved(values: Record<string, unknown>): boolean;
}

/** Saving, discarding and resuming the current user's draft of a step form. */
export function useDraft(page: FormPage, api: FormApi): Draft {
  const { adapter, t, locale } = useBrume();
  const confirm = useConfirm();
  const [pending, setPending] = useState<FormDraft | null>(page.draft ?? null);
  const [saving, setSaving] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [uploads] = useState<UploadMeta>(() => new Map());
  const saved = useRef<Record<string, unknown> | null>(null);
  const latest = useRef({ api, page, pending });
  latest.current = { api, page, pending };
  const mounted = useRef(true);
  const busy = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function save(step: string) {
    const { api, page, pending } = latest.current;
    if (!page.draftUrl || busy.current) return;
    // The same refusal as 下一步 and the submit: a draft saved now would miss the file.
    if (api.pendingUploads) {
      toast.info(t('form.pendingUploads'));
      return;
    }
    if (pending) {
      const ok = await confirm({
        title: t('steps.replaceDraft.title'),
        description: t('steps.replaceDraft.body', { time: draftTime(pending, locale) }),
        confirmLabel: t('steps.replaceDraft.confirm'),
        tone: 'danger',
      });
      if (!ok || !mounted.current) return;
    }
    await write(step);
  }

  async function autosave(step: string) {
    const { api, page, pending } = latest.current;
    if (!page.draftUrl || busy.current || pending) return;
    // The baseline is the last saved values once there are any (any edit since makes new values), else the page's.
    const unchanged = saved.current !== null ? saved.current === api.values : !api.dirty;
    if (unchanged) return;
    await write(step);
  }

  async function write(step: string) {
    const { api, page } = latest.current;
    if (!page.draftUrl || busy.current) return;
    busy.current = true;
    setSaving(true);
    const values = api.values;
    const { stateId } = api;
    try {
      const body: DraftSaveRequest = { values: submitValues(api.fields, values), step };
      const res = await adapter.request<DraftSaveResponse | ErrorResponse>({
        method: 'put',
        url: page.draftUrl,
        body,
      });
      if (!mounted.current || latest.current.api.stateId !== stateId) return;
      if (res.status >= 200 && res.status < 300) {
        saved.current = values;
        // A newer save supersedes the one the page arrived with.
        setPending(null);
        toast.success(t('steps.draftSaved'));
        return;
      }
      // A 422 explains itself (too large, unknown step); anything else gets the general copy.
      const reason =
        res.status === 422
          ? Object.values((res.data as ErrorResponse | null)?.errors ?? {}).flat()[0]
          : undefined;
      toast.error(reason ?? t('steps.draftFailed'));
    } catch {
      if (mounted.current) toast.error(t('steps.draftFailed'));
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  async function discard() {
    const { page } = latest.current;
    if (!page.draftUrl || busy.current) return;
    busy.current = true;
    setDiscarding(true);
    try {
      const res = await adapter.request({ method: 'delete', url: page.draftUrl });
      if (!mounted.current) return;
      if (res.status >= 200 && res.status < 300) setPending(null);
      else toast.error(failureMessage(res, t));
    } catch {
      if (mounted.current) toast.error(t('http.networkError'));
    } finally {
      busy.current = false;
      if (mounted.current) setDiscarding(false);
    }
  }

  function resume(): string {
    const { api, page } = latest.current;
    if (!pending) return '';
    for (const upload of Object.values(pending.uploads)) uploads.set(upload.token, upload);
    // Password fields are never in a draft; they keep what the page brought (empty).
    api.reset({ ...page.values, ...pending.values });
    saved.current = latest.current.api.values;
    setPending(null);
    return pending.step;
  }

  return {
    save,
    autosave,
    discard,
    resume,
    pending,
    saving,
    busy: saving || discarding,
    uploads,
    isSaved: (values) => saved.current !== null && saved.current === values,
  };
}
