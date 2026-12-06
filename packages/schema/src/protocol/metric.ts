import { type Static, Type } from '@sinclair/typebox';
import { TypeCompiler } from '@sinclair/typebox/compiler';
import { MetricNodeSchema } from '../metric';
import type { ValidationResult } from '../page';
import { validateMetricRules } from '../page-rules';

/** Request header of a range switch; a route without it answers the whole page as usual. */
export const METRIC_HEADER = 'X-Brume-Metric';
/** Query parameter family: `metric[<key>]=<range>`. */
export const METRIC_QUERY = 'metric';

/** The answer to a range switch: the one card, in the same shape as in the page. */
export const MetricResponseSchema = Type.Object({
  schemaVersion: Type.String(),
  node: MetricNodeSchema,
});
export type MetricResponse = Static<typeof MetricResponseSchema>;

const compiled = TypeCompiler.Compile(MetricResponseSchema);

export function validateMetricResponse(value: unknown): ValidationResult {
  if (compiled.Check(value)) {
    const errors = validateMetricRules(value.node, '/node');
    return errors.length === 0 ? { ok: true } : { ok: false, errors };
  }
  const errors = [...compiled.Errors(value)].map(
    (e) => `${e.path === '' ? '/' : e.path}: ${e.message}`,
  );
  return { ok: false, errors };
}

/** Matches `metric[<key>]` with a key exactly as `MetricNode.key` allows. */
const PARAM = /^metric\[([a-z0-9-]+)\]$/;

function split(url: string): { path: string; query: string; hash: string } {
  const hashAt = url.indexOf('#');
  const hash = hashAt === -1 ? '' : url.slice(hashAt);
  const rest = hashAt === -1 ? url : url.slice(0, hashAt);
  const queryAt = rest.indexOf('?');
  return {
    path: queryAt === -1 ? rest : rest.slice(0, queryAt),
    query: queryAt === -1 ? '' : rest.slice(queryAt + 1),
    hash,
  };
}

/**
 * The page URL after switching card `key` to `range`: sets `metric[<key>]`, or removes it when
 * `range` is the card's default (`defaultRange` null: no default known, the range is always set). Other parameters (including other cards' `metric[...]`) and the
 * hash are kept; the brackets stay literal in the result.
 */
export function metricRangeUrl(
  currentUrl: string,
  key: string,
  range: string,
  defaultRange: string | null,
): string {
  const { path, query, hash } = split(currentUrl);
  const params = new URLSearchParams(query);
  const name = `${METRIC_QUERY}[${key}]`;
  if (range === defaultRange) params.delete(name);
  else params.set(name, range);
  const search = params.toString().replace(/%5B/gi, '[').replace(/%5D/gi, ']');
  return path + (search ? `?${search}` : '') + hash;
}

/**
 * The range a URL asks of card `key`, or null when it asks none or the value is malformed
 * (`?metric=7`, `?metric[key][]=7`: only a single scalar `metric[<key>]` counts).
 */
export function readMetricRange(url: string, key: string): string | null {
  const params = new URLSearchParams(split(url).query);
  let found: string | null = null;
  for (const [name, value] of params) {
    if (PARAM.exec(name)?.[1] === key) found = value; // PHP: the last one wins
  }
  return found;
}
