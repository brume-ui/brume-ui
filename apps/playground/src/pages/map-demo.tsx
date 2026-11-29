import { Button, MapInput, type MapValue } from '@brume-ui/brume-react';
import { FormDialog } from '@brume-ui/brume-renderer';
import { useState } from 'react';
import { buildMapDialogPage } from './map-demo-data';

/**
 * Extra controls of the focused map demo: the same Leaflet field inside a form dialog, and a Google
 * map that loads only when the visitor types their own key and asks for it (the playground has no key
 * and never contacts Google on its own).
 */
export function MapDemoTools() {
  const [open, setOpen] = useState(false);
  const [page] = useState(() => buildMapDialogPage());
  const [draftKey, setDraftKey] = useState('');
  // Component state only: never stored, never in the URL.
  const [key, setKey] = useState<string | null>(null);
  const [value, setValue] = useState<MapValue>({});
  return (
    <div className="pg-section">
      <Button variant="outline" onClick={() => setOpen(true)}>
        在彈窗中編輯
      </Button>
      <div data-testid="map-google-setup">
        <p>
          Google 地圖需要你自己的 Google Maps API 金鑰。按下「載入 Google
          地圖」後，瀏覽器會用這把金鑰連線到 Google；Brume 不會儲存金鑰，重新整理頁面後就會清除。
        </p>
        <label>
          Google Maps API 金鑰{' '}
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={draftKey}
            onChange={(event) => setDraftKey(event.target.value)}
          />
        </label>
        <Button
          variant="outline"
          disabled={draftKey.trim() === ''}
          onClick={() => setKey(draftKey.trim())}
        >
          載入 Google 地圖
        </Button>
      </div>
      {key ? (
        <div data-testid="map-google-demo">
          <MapInput
            label="Google 門市位置"
            provider="google"
            google={{ key }}
            value={value}
            onChange={setValue}
            height={240}
          />
        </div>
      ) : null}
      <FormDialog page={page} open={open} onOpenChange={setOpen} onSaved={() => setOpen(false)} />
    </div>
  );
}
