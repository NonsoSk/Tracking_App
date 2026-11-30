/**
 * Sending a receipt photo with a message to WhatsApp.
 *
 * Links like wa.me can only carry text. To attach a picture, the app hands the
 * photo and the message to the phone's share sheet; the person picks WhatsApp
 * and the chat. On Android the message arrives as the photo's caption.
 */

export type ShareResult = 'shared' | 'cancelled' | 'unsupported';

export function canSharePhotos(): boolean {
  try {
    if (typeof navigator === 'undefined' || !navigator.canShare) return false;
    const probe = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'receipt.jpg', { type: 'image/jpeg' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/**
 * Must be called straight from a tap (browsers only allow sharing then).
 * "shared" means a target app was picked; the app can't see inside WhatsApp
 * to know the message was finally sent.
 */
export function sharePhoto(file: File, text: string): Promise<ShareResult> {
  try {
    return navigator.share({ files: [file], text }).then(
      () => 'shared' as const,
      (e: unknown) => ((e as Error)?.name === 'AbortError' ? 'cancelled' : 'unsupported'),
    );
  } catch {
    return Promise.resolve('unsupported');
  }
}

/** Turns a stored photo back into a file that can be shared again. */
export async function photoFile(src: string, name: string): Promise<File> {
  const blob = await (await fetch(src)).blob();
  return new File([blob], name, { type: blob.type || 'image/jpeg' });
}

/** wa.me link with a ready message, for phones that can't share photos. */
export function whatsappLink(phone: string | null, text: string): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  const intl = digits.startsWith('0') ? `234${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}
