import { Alert } from '@brume-ui/brume-react';

/** A node type this renderer does not know: a notice for that node only, the rest renders. */
export function UnknownNode({ type }: { type: string }) {
  return <Alert tone="warning">Unknown page node: {type}</Alert>;
}
