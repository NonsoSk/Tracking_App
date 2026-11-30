import { Camera, ImageUp, Trash2, X } from 'lucide-react';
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
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read the photo.'))), 'image/jpeg', quality),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Loads a stored receipt's address for an <img>. */
export function useReceiptSrc(ref: string | null): string | null {
  const { backend } = useApp();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setSrc(null);
    if (ref) backend.receiptSrc(ref).then((s) => live && setSrc(s), () => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [backend, ref]);
  return src;
}

/** Shows a stored receipt photo. */
export function ReceiptImage({ refValue }: { refValue: string }) {
  const src = useReceiptSrc(refValue);
  if (!src) return null;
  return <img className="receipt-thumb" src={src} alt="Receipt" />;
}

/** A small receipt thumbnail that opens full screen when tapped. */
export function ReceiptThumb({ refValue, size = 56 }: { refValue: string; size?: number }) {
  const src = useReceiptSrc(refValue);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="receipt-mini"
        style={{ width: size, height: size }}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        aria-label="See the receipt"
      >
        {src ? <img src={src} alt="" /> : <Camera size={18} />}
      </button>
      {open && src && <ReceiptViewer src={src} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ReceiptViewer({ src, onClose }: { src: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label="Receipt" onClick={onClose}>
      <button className="icon-btn viewer-close" onClick={onClose} aria-label="Close">
        <X />
      </button>
      <img src={src} alt="Receipt" onClick={(e) => e.stopPropagation()} />
    </div>
  );
}

/**
 * Two big buttons to add a photo: from the gallery (a screenshot of the OPay
 * receipt) or straight from the camera. Calls back with the compressed photo.
 */
export function PhotoButtons({
  onPhoto,
  busy,
  compact,
}: {
  onPhoto: (blob: Blob) => void;
  busy?: boolean;
  compact?: boolean;
}) {
  const { backend, toast } = useApp();
  const galleryId = useId();
  const cameraId = useId();
  const small = backend.mode === 'demo';
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      onPhoto(await compressPhoto(file, small ? 900 : 1400, small ? 0.6 : 0.78));
    } catch (err) {
      toast((err as Error).message || 'Could not read the photo.', 'bad');
    }
  };
  return (
    <div className={compact ? 'btn-row' : 'photo-buttons'}>
      <label htmlFor={galleryId} className={`btn ${compact ? 'btn-soft' : 'photo-btn'}`} aria-disabled={busy}>
        <ImageUp />
        <span>
          {compact ? 'Choose photo' : 'Screenshot'}
          {!compact && <small>from OPay or gallery</small>}
        </span>
      </label>
      <label htmlFor={cameraId} className={`btn ${compact ? 'btn-soft' : 'photo-btn'}`} aria-disabled={busy}>
        <Camera />
        <span>
          {compact ? 'Take photo' : 'Take a photo'}
          {!compact && <small>with the camera</small>}
        </span>
      </label>
      <input id={galleryId} type="file" accept="image/*" className="visually-hidden" onChange={pick} />
      <input id={cameraId} type="file" accept="image/*" capture="environment" className="visually-hidden" onChange={pick} />
    </div>
  );
}

/** Photo field for forms: shows the photo once added. Calls back with a stored reference. */
export function ReceiptPicker({
  businessId,
  value,
  onChange,
  label = 'Photo of the receipt',
  required,
}: {
  businessId: string;
  value: string | null;
  onChange: (ref: string | null) => void;
  label?: string;
  required?: boolean;
}) {
  const { backend, toast } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <div className="field">
      <span className="label">
        {label} {required ? <span className="req">required</span> : <span className="muted small">(optional)</span>}
      </span>
      {value && <ReceiptImage refValue={value} />}
      {busy && <p className="small muted">Saving photo…</p>}
      <PhotoButtons
        compact
        busy={busy}
        onPhoto={async (blob) => {
          setBusy(true);
          try {
            onChange(await backend.saveReceipt(businessId, blob));
          } catch (err) {
            toast((err as Error).message || 'Could not save the photo.', 'bad');
          } finally {
            setBusy(false);
          }
        }}
      />
      {value && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)} style={{ alignSelf: 'flex-start' }}>
          <Trash2 /> Remove photo
        </button>
      )}
    </div>
  );
}
