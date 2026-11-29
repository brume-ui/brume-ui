import { type Static, Type } from '@sinclair/typebox';

/** 地名搜尋（Leaflet 的 `search.url`）的 200 回應，最多 5 筆；`lat`／`lng` 是十進位字串，格式同 map 的值。 */
export const GeocodeResponseSchema = Type.Object({
  results: Type.Array(
    Type.Object({
      label: Type.String(),
      lat: Type.String(),
      lng: Type.String(),
    }),
    { maxItems: 5 },
  ),
});
export type GeocodeResponse = Static<typeof GeocodeResponseSchema>;
