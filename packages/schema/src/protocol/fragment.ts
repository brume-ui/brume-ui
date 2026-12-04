import { type Static, Type } from '@sinclair/typebox';
import { PageNodeSchema } from '../page-node';

/** Request header of lazy widget content; a route without it answers 404. */
export const FRAGMENT_HEADER = 'X-Brume-Fragment';

/**
 * Lazy modal / DialogTable content. `page` (1-based) and `hasMore` are present only when the
 * route declared pagination. Nodes may not contain `grid`, `form`, a lazy `modal` or a
 * `dialogTable` (hand-written rule, `validateFragmentResponse`).
 */
export const FragmentResponseSchema = Type.Object({
  schemaVersion: Type.String(),
  nodes: Type.Array(PageNodeSchema),
  page: Type.Optional(Type.Integer({ minimum: 1 })),
  hasMore: Type.Optional(Type.Boolean()),
});
export type FragmentResponse = Static<typeof FragmentResponseSchema>;
