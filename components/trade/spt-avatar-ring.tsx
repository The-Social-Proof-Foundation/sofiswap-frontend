'use client';

import { useRingGradientFromImage } from '@/hooks/useRingGradientFromImage';

// Keep profile photos proportional to the original 48px account menu avatar.
export function profileRingLayout(size: number) {
  const scale = size / 48;
  const stroke = 2.35 * scale;
  return { stroke, inset: 4 * scale + stroke / 2 };
}

export function SptAvatarRing({
  photo, percent, size, stroke, post = false, height,
}: {
  photo?: string | null;
  percent: number;
  size: number;
  stroke: number;
  post?: boolean;
  /** Post outlines only: fill a `size` × `height` box instead of the inset portrait card. */
  height?: number;
}) {
  const progress = Math.min(100, Math.max(0, percent));
  const { ringGradient } = useRingGradientFromImage(progress ? photo : null);
  const center = size / 2;
  const diameter = size - stroke;
  const outline = post && height ? (
    <rect x={stroke / 2} y={stroke / 2} width={diameter} height={height - stroke} rx="6.25" pathLength={100} />
  ) : post ? (
    <rect x={4.5 + stroke / 2} y={stroke / 2} width={diameter - 9} height={diameter} rx="6.25" pathLength={100} />
  ) : (
    <circle cx={center} cy={center} r={diameter / 2} pathLength={100} />
  );

  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-0 text-foreground transition-transform duration-150 group-hover:scale-[1.015]"
      style={{ width: '100%', height: '100%' }}
      viewBox={`0 0 ${size} ${height ?? size}`}
      fill="none"
      strokeWidth={stroke}
    >
      <g stroke="currentColor" strokeOpacity={0.18}>{outline}</g>
      {progress > 0 && (
        <g
          transform={`rotate(${post ? 180 : 90} ${center} ${(height ?? size) / 2})`}
          stroke={ringGradient?.from ?? 'hsl(var(--primary))'}
          strokeLinecap="round"
          strokeDasharray={`${progress} 100`}
          className="motion-safe:transition-[stroke,stroke-dasharray] motion-safe:duration-300"
        >
          {outline}
        </g>
      )}
    </svg>
  );
}
