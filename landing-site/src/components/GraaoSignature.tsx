import React, { useEffect, useRef } from 'react';

const HEAD =
  'M343 670L340 560C340 482 374 406 404 362C424 262 458 108 508 26C520 0 568 -6 594 18C667 64 767 149 822 207C880 186 940 173 1000 173C1062 173 1126 182 1183 205C1270 110 1360 30 1418 10C1445 -2 1482 0 1493 26C1536 100 1574 212 1596 362C1626 406 1660 482 1660 560L1656 670Z';
const EYE_HOLES =
  'M543 500a165 152 0 1 0 330 0a165 152 0 1 0 -330 0ZM1128 500a164 152 0 1 0 328 0a164 152 0 1 0 -328 0Z';
const NOSE_HOLE =
  'M999.5 561L1020.7 539.8A8.5 8.5 0 0 1 1032.7 551.8L1011.5 573L1032.7 594.2A8.5 8.5 0 0 1 1020.7 606.2L999.5 585L978.3 606.2A8.5 8.5 0 0 1 966.3 594.2L987.5 573L966.3 551.8A8.5 8.5 0 0 1 978.3 539.8Z';
const WHISKERS = 'M283 500 390 521M263 616 390 591M1716 495 1610 514M1735 612 1610 584';

const EYES = [
  { cx: 708, cy: 500, px: 721.5, py: 493 },
  { cx: 1292, cy: 500, px: 1277.5, py: 492.5 },
];

const REACH_X = 88;
const REACH_Y = 76;
const FULL_AT = 220;

interface GraaoMarkProps {
  className?: string;
  accentColor?: string;
  interactive?: boolean;
}

/**
 * Logo oficial do graao (graao-gato.svg + comportamento de gato.js):
 * Pupilas acompanham o cursor suavemente e piscam ao clique, respeitando prefers-reduced-motion.
 */
export function GraaoMark({
  className = 'w-[54px] h-[25px]',
  accentColor = '#FF6B1A',
  interactive = true,
}: GraaoMarkProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!interactive || typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    let frame = 0;
    let pointer: { x: number; y: number } | null = null;

    const updatePupils = () => {
      frame = 0;
      const svg = svgRef.current;
      if (!svg) return;
      const ctm = svg.getScreenCTM?.();
      const pupils = svg.querySelectorAll<SVGEllipseElement>('.g-pupila');

      pupils.forEach((pupil) => {
        const idx = Number(pupil.dataset.eyeIndex);
        const eye = EYES[idx];
        if (!eye) return;
        if (!pointer || !ctm) {
          pupil.style.transform = '';
          return;
        }
        const inv = ctm.inverse();
        const ux = inv.a * pointer.x + inv.c * pointer.y + inv.e;
        const uy = inv.b * pointer.x + inv.d * pointer.y + inv.f;
        const dx = ux - eye.cx;
        const dy = uy - eye.cy;
        const dist = Math.hypot(dx, dy);
        const scale = Math.hypot(ctm.a, ctm.b);
        if (!dist) {
          pupil.style.transform = `translate(${(eye.cx - eye.px).toFixed(1)}px, ${(eye.cy - eye.py).toFixed(1)}px)`;
          return;
        }
        const t = Math.min(1, (dist * scale) / FULL_AT);
        const ox = eye.cx + (dx / dist) * REACH_X * t - eye.px;
        const oy = eye.cy + (dy / dist) * REACH_Y * t - eye.py;
        pupil.style.transform = `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px)`;
      });
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(updatePupils);
    };

    const onPointerMove = (e: PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY };
      schedule();
    };

    const onPointerDown = () => {
      const svg = svgRef.current;
      if (!svg) return;
      svg.querySelectorAll<SVGEllipseElement>('.g-palpebra').forEach((lid) => {
        lid.animate?.(
          [
            { transform: 'scaleY(0)' },
            { transform: 'scaleY(1)', offset: 0.4 },
            { transform: 'scaleY(1)', offset: 0.6 },
            { transform: 'scaleY(0)' },
          ],
          { duration: 220, easing: 'ease-in-out' }
        );
      });
    };

    const onPointerLeave = () => {
      pointer = null;
      schedule();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.documentElement.addEventListener('pointerleave', onPointerLeave);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [interactive]);

  return (
    <svg
      ref={svgRef}
      viewBox="236 0 1528 696"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`overflow-visible shrink-0 transition-transform duration-500 ${className}`}
      style={{ color: accentColor }}
      aria-hidden="true"
      focusable="false"
    >
      <g fill="currentColor">
        <path fillRule="evenodd" d={`${HEAD}${EYE_HOLES}${NOSE_HOLE}`} />
        <path
          d={WHISKERS}
          fill="none"
          stroke="currentColor"
          strokeWidth="53"
          strokeLinecap="round"
        />
        <rect x="236" y="657" width="1528" height="33" rx="16.5" />
        {EYES.map((eye, idx) => (
          <ellipse
            key={`pupil-${idx}`}
            className="g-pupila"
            data-eye-index={idx}
            cx={eye.px}
            cy={eye.py}
            rx="63.5"
            ry="62"
            style={{ transition: 'transform 150ms ease-out' }}
          />
        ))}
        {EYES.map((eye, idx) => (
          <ellipse
            key={`lid-${idx}`}
            className="g-palpebra"
            cx={eye.cx}
            cy={eye.cy}
            rx="190"
            ry="185"
            style={{ transformBox: 'fill-box', transformOrigin: '50% 0', transform: 'scaleY(0)' }}
          />
        ))}
      </g>
    </svg>
  );
}

interface GraaoWordmarkProps {
  darkSurface?: boolean;
  className?: string;
}

export function GraaoWordmark({ darkSurface = false, className = '' }: GraaoWordmarkProps) {
  return (
    <span
      className={`group inline-flex items-center gap-1 font-display text-[22px] font-extrabold tracking-[-0.05em] leading-none whitespace-nowrap shrink-0 ${
        darkSurface ? 'text-[#F5F5F5]' : 'text-[#1A1A1A]'
      } ${className}`}
    >
      <GraaoMark className="w-[54px] h-[25px] group-hover:-translate-y-0.5 group-hover:scale-105" />
      <span>graao</span>
    </span>
  );
}
