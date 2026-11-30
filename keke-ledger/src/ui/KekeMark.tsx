const BODY =
  'M14 50 C14 30 19 13 40 9 C44 8 48 8 52 8 H86 C93 8 97 11 100 17 L111 41 C113 45 113 49 110 52 L104 59 C103 60 102 61 100 61 H18 C15 61 14 59 14 57 Z';
const SIDE = 'M26 40 V23 C27 17 32 14 40 14 H60 V40 Z';
const FRONT = 'M66 14 H86 C89 14 92 16 94 19 L104 40 H66 Z';

/** A side view of a keke: canopy, open sides, big rear wheel, small front wheel. */
function KekeShapes({ body, cut }: { body: string; cut: string }) {
  return (
    <>
      <path d={BODY} fill={body} />
      <path d={SIDE} fill={cut} />
      <path d={FRONT} fill={cut} />
      <g fill={body} stroke={cut} strokeWidth="3">
        <circle cx="32" cy="65" r="12.5" />
        <circle cx="104" cy="67" r="10.5" />
      </g>
      <circle cx="32" cy="65" r="4.5" fill={cut} />
      <circle cx="104" cy="67" r="4" fill={cut} />
    </>
  );
}

/** Decorative keke drawing. Body uses currentColor; openings use `cut`. */
export function KekeArt({ className, cut = 'var(--hero)' }: { className?: string; cut?: string }) {
  return (
    <svg className={className} viewBox="0 0 124 80" aria-hidden="true">
      <KekeShapes body="currentColor" cut={cut} />
    </svg>
  );
}

/** The app mark: a navy keke on a yellow tile. */
export function KekeLogo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#FFC21A" />
      <g transform="translate(3.5 12) scale(0.46)">
        <KekeShapes body="#142039" cut="#FFC21A" />
      </g>
    </svg>
  );
}
