/**
 * The Keke Ledger monogram: a geometric K on a rounded tile.
 * "navy" (default) is yellow on navy, for light grounds and the app icon;
 * "yellow" is navy on yellow, for use on the navy header.
 */
export function BrandMark({ size = 36, tone = 'navy' }: { size?: number; tone?: 'navy' | 'yellow' }) {
  const tile = tone === 'navy' ? '#0E1A3A' : '#F7B500';
  const mark = tone === 'navy' ? '#F7B500' : '#0E1A3A';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill={tile} />
      <MonogramK color={mark} />
    </svg>
  );
}

export function MonogramK({ color }: { color: string }) {
  return (
    <g>
      <rect x="18" y="16" width="8" height="32" fill={color} />
      <path d="M27.5 32 L41 16 H50.5 L36.8 32 L50.5 48 H41 Z" fill={color} />
    </g>
  );
}
