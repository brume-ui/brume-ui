/** The fake endpoint behind the `#/metrics` demo: a page URL asked for one card (`X-Brume-Metric`). */
import type { HttpRequest, HttpResponse } from '@brume-ui/brume-react';
import {
  METRIC_HEADER,
  type MetricResponse,
  readMetricRange,
  SCHEMA_VERSION,
} from '@brume-ui/brume-schema';
import {
  buildMetric,
  DEFAULT_RANGE,
  FAIL_RANGE,
  METRICS_URL,
  SLOW_MS,
  SLOW_RANGE,
} from './metrics-data';

const LATENCY_MS = 150;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const header = (req: HttpRequest, name: string) =>
  Object.entries(req.headers ?? {}).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];
const pathOf = (url: string) => url.split(/[?#]/)[0] ?? '';

/**
 * Answers `GET <page url>?metric[<key>]=<range>` with `X-Brume-Metric: <key>` the way the server
 * does: the card alone at that range. 404 for an unknown key, 422 for a range the card lacks, 500
 * for the {@link FAIL_RANGE} option; the {@link SLOW_RANGE} answers late (a quick later switch
 * overtakes it).
 */
export function createMetricsResponder() {
  return async (req: HttpRequest): Promise<HttpResponse> => {
    const key = header(req, METRIC_HEADER);
    if (req.method !== 'get' || pathOf(req.url) !== METRICS_URL || key === undefined)
      return { status: 404, data: { message: '找不到這個端點。' } };
    // The declared default is left out of the address, so a request without the parameter asks it.
    const range = readMetricRange(req.url, key) ?? DEFAULT_RANGE[key] ?? null;
    await wait(range === SLOW_RANGE ? SLOW_MS : LATENCY_MS);
    if (req.signal?.aborted) return { status: 0, data: { message: '已取消' } };
    if (range === FAIL_RANGE) return { status: 500, data: { message: '伺服器發生錯誤。' } };
    const node = range === null ? undefined : buildMetric(key, range);
    if (!node) {
      const known = buildMetric(key, '7') ?? buildMetric(key, '30');
      return known
        ? { status: 422, data: { message: '不支援這個區間。' } }
        : { status: 404, data: { message: '找不到這張卡片。' } };
    }
    const body: MetricResponse = { schemaVersion: SCHEMA_VERSION, node };
    return { status: 200, data: body };
  };
}
