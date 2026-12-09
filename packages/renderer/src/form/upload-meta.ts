import type { UploadTempResponse } from '@brume-ui/brume-schema';
import { createContext } from 'react';

/**
 * What the client knows about temporary uploads, by token: the name, size and preview a bare
 * `{ token }` value cannot carry. A resumed draft seeds it from `draft.uploads`; fresh uploads add
 * themselves. Without a provider, a token value shows the token.
 */
export type UploadMeta = Map<string, UploadTempResponse>;
export const UploadMetaContext = createContext<UploadMeta | null>(null);
