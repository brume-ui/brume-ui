import { failureMessage, isSafeHref, toast, useBrume } from '@brume-ui/brume-react';
import type {
  AfterSave,
  ErrorResponse,
  FormPage,
  FormSubmitResponse,
  FormSubmitSuccess,
} from '@brume-ui/brume-schema';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { triggerDownload } from '../grid/actions/feedback';
import { formIdentity } from './form-identity';
import type { FormViewHandle } from './form-view';
import { withoutHiddenSteps } from './steps';
import { submitValues } from './structural';
import { clientErrorScope } from './traversal';
import type { FormApi } from './use-form-state';

/** Returns only saved records; hook cancellation never resets the form or invokes success flows. */
export function useFormSubmit(
  page: FormPage,
  api: FormApi,
  view: RefObject<FormViewHandle | null>,
): {
  submit(after: AfterSave): Promise<FormSubmitSuccess | null>;
  submitting: boolean;
} {
  const { adapter, t } = useBrume();
  const locked = useRef(false);
  const current = useRef({ page, api });
  current.current = { page, api };
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [submitting, setSubmitting] = useState(false);
  async function submit(after: AfterSave): Promise<FormSubmitSuccess | null> {
    const endpoint = page.submit;
    // A form page without `submit` is read-only: nothing to send.
    if (!endpoint || locked.current || api.submitting) return null;
    if (api.pendingUploads) {
      toast.info(t('form.pendingUploads'));
      return null;
    }
    let valid = false;
    flushSync(() => {
      valid = api.validateAll();
    });
    if (!valid) {
      // Focus what blocked: a client rule, not an earlier stale server error.
      view.current?.focusFirstError(clientErrorScope(api.fields));
      return null;
    }
    locked.current = true;
    const version = api.resetVersion;
    const values = api.values;
    // keyValue/list/tree go out as validated: trimmed keys, blank rows and items dropped, canonical trees.
    // Step forms leave out the values of a step hidden by its condition.
    const body = withoutHiddenSteps(page.form, api, submitValues(api.fields, values));
    const identity = formIdentity(page);
    // Cleanup owns the state generation even when a changed page invalidates its response.
    const ownsState = () =>
      mounted.current &&
      current.current.api.stateId === api.stateId &&
      api.resetVersion === version;
    const relevant = () => ownsState() && formIdentity(current.current.page) === identity;
    flushSync(() => {
      setSubmitting(true);
      api.setSubmitting(true);
    });
    try {
      const res = await adapter.request<FormSubmitResponse | ErrorResponse>({
        method: endpoint.method,
        url: endpoint.url,
        body: { values: body, after },
      });
      if (!relevant()) return null;
      if (res.status === 422) {
        flushSync(() => {
          api.setServerErrors((res.data as ErrorResponse).errors ?? {});
          api.setSubmitting(false);
          setSubmitting(false);
        });
        view.current?.focusFirstError();
        return null;
      }
      if (res.status < 200 || res.status >= 300) {
        api.refreshCaptchas?.();
        toast.error(failureMessage(res, t));
        return null;
      }
      const data = res.data as FormSubmitResponse;
      const fb = data.feedback;
      if (fb?.toast) toast[fb.toast.type](fb.toast.message);
      if (fb?.download) triggerDownload(fb.download.url, fb.download.filename);
      if (data.cancelled === true) {
        if (fb?.redirect && isSafeHref(fb.redirect)) adapter.visit(fb.redirect);
        else if (!fb?.redirect && fb?.refresh) adapter.reload();
        return null;
      }
      // A programmatic write during the request must not be erased by its response.
      if (current.current.api.values !== values) return null;
      flushSync(() => {
        api.reset(body);
        // A success that stays on this form must not offer the used answer again.
        api.refreshCaptchas?.();
      });
      return data;
    } catch {
      if (relevant()) {
        api.refreshCaptchas?.();
        toast.error(t('http.networkError'));
      }
      return null;
    } finally {
      locked.current = false;
      if (ownsState()) api.setSubmitting(false);
      if (mounted.current) setSubmitting(false);
    }
  }
  return { submit, submitting };
}
