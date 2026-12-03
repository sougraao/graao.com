import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, useScroll, useSpring, useReducedMotion } from 'motion/react';
import { ChevronUp, ChevronDown, List } from 'lucide-react';

export interface NarrativeChapter {
  id: string;
  num: string;
  label: string;
  act: string;
  navGroup: 'produto' | 'agencias' | 'solucoes' | 'planos';
}

export const NARRATIVE_CHAPTERS: NarrativeChapter[] = [
  { id: 'descoberta', num: '01', label: 'Descoberta', act: 'Ato 01', navGroup: 'produto' },
  { id: 'ruptura', num: '02', label: 'O problema', act: 'Ato 02', navGroup: 'produto' },
  { id: 'novo-modelo', num: '03', label: 'Novo modelo', act: 'Ato 03', navGroup: 'agencias' },
  { id: 'white-label-lab', num: '04', label: 'White Label Lab', act: 'Ato 03', navGroup: 'agencias' },
  { id: 'ecossistema', num: '05', label: 'Ecossistema', act: 'Ato 04', navGroup: 'produto' },
  { id: 'ia-aplicada', num: '06', label: 'IA aplicada', act: 'Ato 04', navGroup: 'produto' },
  { id: 'simulador', num: '07', label: 'Simulador', act: 'Ato 04', navGroup: 'solucoes' },
  { id: 'segmentos', num: '08', label: 'Segmentos', act: 'Ato 04', navGroup: 'solucoes' },
  { id: 'comparativo', num: '09', label: 'Comparativo', act: 'Ato 05', navGroup: 'planos' },
  { id: 'planos', num: '10', label: 'Planos & FAQ', act: 'Ato 05', navGroup: 'planos' },
];

export function useActiveChapter(enabled = true) {
  const [activeId, setActiveId] = useState<string>('descoberta');

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !('IntersectionObserver' in window)) return;

    const elements = NARRATIVE_CHAPTERS.map((ch) => document.getElementById(ch.id)).filter(
      (el): el is HTMLElement => Boolean(el)
    );
    if (!elements.length) return;

    const visibleMap = new Map<string, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            visibleMap.set(entry.target.id, entry.intersectionRatio);
          } else {
            visibleMap.delete(entry.target.id);
          }
        }
        if (visibleMap.size > 0) {
          let bestId = 'descoberta';
          let bestRatio = -1;
          visibleMap.forEach((ratio, id) => {
            if (ratio > bestRatio) {
              bestRatio = ratio;
              bestId = id;
            }
          });
          setActiveId(bestId);
        }
      },
      {
        rootMargin: '-20% 0px -45% 0px',
        threshold: [0.05, 0.25, 0.5, 0.75],
      }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [enabled]);

  return NARRATIVE_CHAPTERS.find((c) => c.id === activeId) || NARRATIVE_CHAPTERS[0];
}

/**
 * Subtle 2px scroll progress hairline driven by page scroll.
 */
export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const prefersReducedMotion = useReducedMotion();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    restDelta: 0.001,
  });

  if (prefersReducedMotion) return null;

  return (
    <motion.div
      aria-hidden="true"
      className="h-[2px] w-full origin-left bg-[#FF6B1A] rounded-full"
      style={{ scaleX }}
    />
  );
}

interface EditorialRevealProps {
  children: React.ReactNode;
  delay?: number;
  className?: string;
  yOffset?: number;
}

/**
 * Compositor-only reveal wrapper (transform + opacity) that preserves
 * accessibility and disables motion under prefers-reduced-motion.
 */
export function EditorialReveal({
  children,
  delay = 0,
  className = '',
  yOffset = 22,
}: EditorialRevealProps) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: yOffset }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.14 }}
      transition={{
        duration: 0.6,
        delay,
        ease: [0.16, 1, 0.3, 1],
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface ScrollChapterGuideProps {
  activeChapter: NarrativeChapter;
  onSelectChapter: (anchor: string) => void;
}

/**
 * Scroll-controlled Liquid Glass chapter navigator pill.
 * Guides the reader across the 5 narrative acts without overlapping content.
 */
export function ScrollChapterGuide({
  activeChapter,
  onSelectChapter,
}: ScrollChapterGuideProps) {
  const [expanded, setExpanded] = useState(false);
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 180, damping: 28 });

  const currentIdx = NARRATIVE_CHAPTERS.findIndex((c) => c.id === activeChapter.id);
  const prevChapter = currentIdx > 0 ? NARRATIVE_CHAPTERS[currentIdx - 1] : null;
  const nextChapter =
    currentIdx < NARRATIVE_CHAPTERS.length - 1 ? NARRATIVE_CHAPTERS[currentIdx + 1] : null;

  return (
    <aside
      aria-label="Guia de leitura por capítulos"
      className="hidden md:flex fixed bottom-5 left-5 z-40 flex-col items-start gap-2"
    >
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="w-60 rounded-2xl bg-white/92 backdrop-blur-xl border border-[#171717]/12 shadow-2xl p-3"
          >
            <div className="flex items-center justify-between text-[10px] font-mono text-[#5C5C5C] pb-2 mb-2 border-b border-[#171717]/8">
              <span>Roteiro da página</span>
              <span>{activeChapter.num}/09</span>
            </div>
            <div className="space-y-1">
              {NARRATIVE_CHAPTERS.map((chapter) => {
                const isActive = chapter.id === activeChapter.id;
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    onClick={() => {
                      onSelectChapter(`#${chapter.id}`);
                      setExpanded(false);
                    }}
                    className={`w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#FF6B1A] text-[#1A1410] font-bold'
                        : 'text-[#383838] hover:bg-[#F4F4F4] font-medium'
                    }`}
                  >
                    <span className="truncate">{chapter.label}</span>
                    <span className="font-mono text-[10px] opacity-80 shrink-0">
                      {chapter.num}
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Floating Liquid Glass Chapter Pill */}
      <div className="graao-liquid-glass rounded-full border border-[#171717]/12 p-1.5 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-label="Abrir mapa de capítulos"
          className="inline-flex items-center gap-2 pl-2.5 pr-3 py-1.5 rounded-full hover:bg-[#171717]/6 transition-colors cursor-pointer"
        >
          <List className="w-3.5 h-3.5 text-[#B8460B]" />
          <span className="font-mono text-[11px] font-semibold text-[#B8460B] tabular-nums">
            {activeChapter.num}/09
          </span>
          <span className="text-xs font-bold text-[#1A1A1A] whitespace-nowrap">
            {activeChapter.label}
          </span>
        </button>

        {/* Mini live scroll progress bar */}
        <div
          aria-hidden="true"
          className="w-10 h-1 rounded-full bg-[#171717]/12 overflow-hidden hidden sm:block"
        >
          <motion.div
            className="h-full w-full bg-[#FF6B1A] origin-left"
            style={{ scaleX: smoothProgress }}
          />
        </div>

        <div className="flex items-center gap-0.5 pl-1 border-l border-[#171717]/10">
          <button
            type="button"
            disabled={!prevChapter}
            onClick={() => prevChapter && onSelectChapter(`#${prevChapter.id}`)}
            aria-label={prevChapter ? `Capítulo anterior: ${prevChapter.label}` : 'Início da página'}
            className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#383838] hover:bg-[#171717]/8 disabled:opacity-30 cursor-pointer disabled:cursor-default"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!nextChapter}
            onClick={() => nextChapter && onSelectChapter(`#${nextChapter.id}`)}
            aria-label={nextChapter ? `Próximo capítulo: ${nextChapter.label}` : 'Fim da página'}
            className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#383838] hover:bg-[#171717]/8 disabled:opacity-30 cursor-pointer disabled:cursor-default"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
