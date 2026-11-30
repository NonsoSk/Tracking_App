import { useId } from 'react';

/**
 * The Keke Ledger mark: a charcoal K on a yellow tile with a charcoal trim
 * strip along the bottom, like a keke's body and trim.
 * tone "onDark" is for charcoal grounds (header, lock screen): the trim is
 * drawn a shade lighter so it doesn't merge into the background.
 */
export function BrandMark({ size = 36, tone = 'onLight' }: { size?: number; tone?: 'onLight' | 'onDark' }) {
  const clip = useId();
  const trim = tone === 'onDark' ? '#3D4236' : '#232620';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <rect width="64" height="64" rx="14" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="64" height="64" fill="#F7B500" />
        <rect y="53" width="64" height="11" fill={trim} />
      </g>
      <MonogramK color="#232620" />
    </svg>
  );
}

export function MonogramK({ color }: { color: string }) {
  return (
    <g>
      <rect x="18" y="12" width="7.5" height="32" fill={color} />
      <path d="M27 28 L40.5 12 H49.5 L36 28 L49.5 44 H40.5 Z" fill={color} />
    </g>
  );
}
