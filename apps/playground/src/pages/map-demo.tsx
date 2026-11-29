import { Button, MapInput, type MapValue } from '@brume-ui/brume-react';
import { FormDialog } from '@brume-ui/brume-renderer';
import { useState } from 'react';
import { buildMapDialogPage } from './map-demo-data';

/** A placeholder, not a credential: Google rejects it, which is the point of the stub notice. */
const STUB_KEY = 'DEMO-KEY-NOT-CONFIGURED';

/**
 * Extra controls of the focused map demo: the same Leaflet field inside a form dialog, and a Google
 * map that loads only on request (it needs the host's own key, which the playground does not have).
 */
export function MapDemoTools() {
  const [open, setOpen] = useState(false);
  const [page] = useState(() => buildMapDialogPage());
  const [google, setGoogle] = useState(false);
  const [value, setValue] = useState<MapValue>({});
  return (
    <div className="pg-section">
      <Button variant="outline" onClick={() => setOpen(true)}>
        在彈窗中編輯
      </Button>
      <Button variant="outline" aria-pressed={google} onClick={() => setGoogle((x) => !x)}>
        載入 Google 地圖（示範）
      </Button>
      {google ? (
        <div data-testid="map-google-demo">
          <p>
            這裡沒有設定 Google 金鑰，使用的是占位字串：Google
            的指令碼會被拒絕，欄位顯示說明文字，座標輸入仍可使用。
          </p>
          <MapInput
            label="Google 門市位置"
            provider="google"
            google={{ key: STUB_KEY }}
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
