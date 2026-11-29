import { failureMessage, type RichTextUploadResult, useBrume } from '@brume-ui/brume-react';
import {
  type ErrorResponse,
  type RichTextImageResponse,
  UPLOAD_PARAMS,
} from '@brume-ui/brume-schema';
import type { FieldProps } from '../contract';
import { verifiedRowContext } from '../row-identity';
import { resolveAncestorSources } from '../use-remote-options';

type Props = Pick<FieldProps, 'form' | 'path' | 'rowContext' | 'uploadUrl'>;

/**
 * The editor-image upload shared by `richText` and `markdown`: one POST to the page-level
 * `uploadUrl` with the field path, row context and ancestor sources, tracked as a pending upload
 * of the form. A rejection or a failed response resolves to `{ ok: false }`; it never throws, so
 * an editor is never left with a placeholder.
 */
export function useImageUpload(props: Props) {
  const { adapter, t } = useBrume();
  const { form, path, rowContext, uploadUrl } = props;
  return async (file: File, signal: AbortSignal): Promise<RichTextUploadResult> => {
    const finish = form.trackUpload();
    signal.addEventListener('abort', finish, { once: true });
    try {
      try {
        const body = new FormData();
        body.append(UPLOAD_PARAMS.file, file);
        body.append(UPLOAD_PARAMS.field, path);
        const context = verifiedRowContext(form, path, rowContext);
        if (!context) throw new Error('Invalid upload row context');
        if (context.length) body.append(UPLOAD_PARAMS.rowContext, JSON.stringify(context));
        const ancestors = resolveAncestorSources(form, form.getField(path), []);
        if (!ancestors.valid) throw new Error('Invalid upload ancestor context');
        if (ancestors.values.length)
          body.append(UPLOAD_PARAMS.ancestorSources, JSON.stringify(ancestors.values));
        const res = await adapter.request<RichTextImageResponse>({
          method: 'post',
          url: uploadUrl ?? '',
          body,
          signal,
        });
        if (res.status === 200)
          return {
            ok: true,
            url: res.data.url,
            ...(typeof res.data.name === 'string' ? { name: res.data.name } : {}),
          };
        const message =
          res.status === 422
            ? (res.data as unknown as ErrorResponse)?.errors?.file?.[0]
            : undefined;
        return { ok: false, message: message ?? failureMessage(res, t) };
      } catch {
        // A rejection would leave the editor's placeholder behind forever.
        return { ok: false, message: t('upload.failed') };
      }
    } finally {
      signal.removeEventListener('abort', finish);
      finish();
    }
  };
}
