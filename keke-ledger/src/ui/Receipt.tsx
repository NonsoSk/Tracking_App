import { Camera, Trash2 } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useApp } from '../data/AppContext';

/** Shrinks a phone photo to a small JPEG before saving it. */
export async function compressPhoto(file: File, maxSide: number, quality: number): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That file is not a photo.'));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read the photo.'))), 'image/jpeg', quality),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Shows a stored receipt photo. */
export function ReceiptImage({ refValue }: { refValue: string }) {
  const { backend } = useApp();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    backend.receiptSrc(refValue).then((s) => live && setSrc(s), () => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [backend, refValue]);
  if (!src) return null;
  return <img className="receipt-thumb" src={src} alt="Receipt" />;
}

/** "Add a photo" button. Calls back with a stored reference. */
export function ReceiptPicker({
  businessId,
  value,
  onChange,
  label = 'Add a photo of the receipt',
}: {
  businessId: string;
  value: string | null;
  onChange: (ref: string | null) => void;
  label?: string;
}) {
  const { backend, toast } = useApp();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const small = backend.mode === 'demo';
  return (
    <div className="field">
      {value && <ReceiptImage refValue={value} />}
      <div className="btn-row">
        <label htmlFor={id} className="btn btn-soft" aria-disabled={busy}>
          <Camera />
          {busy ? 'Saving photo…' : value ? 'Change photo' : label}
        </label>
        {value && (
          <button type="button" className="btn btn-ghost" onClick={() => onChange(null)} style={{ flex: '0 0 auto' }}>
            <Trash2 /> Remove
          </button>
        )}
      </div>
      <input
        id={id}
        type="file"
        accept="image/*"
        className="visually-hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setBusy(true);
          try {
            const blob = await compressPhoto(file, small ? 900 : 1400, small ? 0.6 : 0.75);
            onChange(await backend.saveReceipt(businessId, blob));
          } catch (err) {
            toast((err as Error).message || 'Could not save the photo.', 'bad');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
