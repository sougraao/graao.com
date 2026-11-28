import React, { useState, useEffect, useRef } from 'react';
import { ChevronDown, Menu, X, ArrowUpRight } from 'lucide-react';
import { GraaoWordmark } from './GraaoSignature';
import { MEGA_MENU_CATEGORIES } from '../data/graaoContent';
import { useBrand } from '../context/BrandContext';
import { trackEvent } from '../utils/analytics';
import { ScrollProgressBar } from './ScrollMotion';

interface MarketingHeaderProps {
  currentPath: string;
  activeNavGroup?: 'produto' | 'agencias' | 'solucoes' | 'planos';
  onNavigate: (path: string, anchor?: string) => void;
}

export function MarketingHeader({
  currentPath,
  activeNavGroup,
  onNavigate,
}: MarketingHeaderProps) {
  const { openModal } = useBrand();
  const [isScrolled, setIsScrolled] = useState(false);
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 24);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMegaMenuOpen(false);
        setMobileOpen(false);
      }
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMegaMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleLinkClick = (label: string, path: string, anchor?: string) => {
    trackEvent('navigation_item_click', { item: label, destination: path });
    setMegaMenuOpen(false);
    setMobileOpen(false);
    onNavigate(path, anchor);
  };

  return (
    <header ref={menuContainerRef} className="sticky top-0 z-50 w-full px-3 sm:px-6 pt-3 pb-1 pointer-events-none">
      <a
        href="#conteudo-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:bg-[#1A1A1A] focus:text-white focus:px-4 focus:py-2 focus:rounded-full focus:text-sm pointer-events-auto"
      >
        Pular para o conteúdo principal
      </a>

      {/* Official graao.com Liquid Glass floating 3-zone header */}
      <div
        className={`relative overflow-hidden graao-liquid-glass pointer-events-auto max-w-[1272px] mx-auto rounded-full px-4 sm:px-5 flex items-center justify-between gap-8 transition-all duration-300 border border-[#171717]/10 ${
          isScrolled ? 'h-[58px]' : 'h-[64px]'
        }`}
      >
        {/* Zone 1: Brand Title (Gato + graao) */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleLinkClick('logo', '/');
          }}
          className="whitespace-nowrap shrink-0 focus-visible:rounded-full"
          aria-label="graao — Página inicial"
        >
          <GraaoWordmark />
        </a>

        {/* Zone 2: Concise single-line navigation links synced to scroll */}
        <nav aria-label="Navegação principal" className="hidden lg:flex items-center gap-6">
          <button
            type="button"
            onClick={() => setMegaMenuOpen((prev) => !prev)}
            aria-expanded={megaMenuOpen}
            aria-controls="produto-megamenu"
            className={`inline-flex items-center gap-1.5 text-[15px] font-semibold transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer ${
              activeNavGroup === 'produto' && currentPath === '/'
                ? 'text-[#B8460B]'
                : 'text-[#383838] hover:text-[#1A1A1A]'
            }`}
          >
            <span>Produto</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                megaMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <a
            href="/white-label"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('para-agencias', '/', '#novo-modelo');
            }}
            className={`text-[15px] font-semibold transition-colors whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4 ${
              currentPath === '/white-label' || (currentPath === '/' && activeNavGroup === 'agencias')
                ? 'text-[#B8460B]'
                : 'text-[#383838] hover:text-[#1A1A1A]'
            }`}
          >
            Para agências
          </a>

          <a
            href="/solucoes"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('solucoes', '/', '#segmentos');
            }}
            className={`text-[15px] font-semibold transition-colors whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4 ${
              currentPath === '/solucoes' || (currentPath === '/' && activeNavGroup === 'solucoes')
                ? 'text-[#B8460B]'
                : 'text-[#383838] hover:text-[#1A1A1A]'
            }`}
          >
            Soluções
          </a>

          <a
            href="/planos"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('planos', '/', '#planos');
            }}
            className={`text-[15px] font-semibold transition-colors whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4 ${
              currentPath === '/planos' || (currentPath === '/' && activeNavGroup === 'planos')
                ? 'text-[#B8460B]'
                : 'text-[#383838] hover:text-[#1A1A1A]'
            }`}
          >
            Planos
          </a>

          <a
            href="/login"
            onClick={() => {
              trackEvent('navigation_item_click', { item: 'entrar' });
            }}
            className="text-[15px] font-semibold text-[#5C5C5C] hover:text-[#1A1A1A] transition-colors whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4 cursor-pointer"
          >
            Entrar
          </a>
        </nav>

        {/* Zone 3: Single Primary Action + Mobile Trigger */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              trackEvent('hero_cta_click', { origin: 'header' });
              openModal('signup');
            }}
            className="hidden sm:inline-flex items-center justify-center px-5 h-[42px] text-[15px] font-bold rounded-full bg-[#FF6B1A] text-[#1A1410] hover:bg-[#FF7F38] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-[0_8px_22px_-10px_rgba(255,107,26,0.75)]"
          >
            Criar minha plataforma
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#171717]/6 text-[#1A1A1A] hover:bg-[#171717]/12 cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Scroll-driven 2px reading progress hairline */}
        <div className="absolute bottom-0 left-6 right-6 pointer-events-none">
          <ScrollProgressBar />
        </div>
      </div>

      {/* Desktop Mega Menu */}
      {megaMenuOpen && (
        <div
          id="produto-megamenu"
          role="region"
          aria-label="Categorias do produto graao"
          className="hidden lg:block pointer-events-auto max-w-[1272px] mx-auto mt-2 rounded-3xl bg-white border border-[#171717]/12 shadow-2xl"
        >
          <div className="px-8 py-8 grid grid-cols-12 gap-8">
            <div className="col-span-3 pr-4 border-r border-[#171717]/10 flex flex-col justify-between">
              <div>
                <p className="font-mono text-xs text-[#B8460B] font-medium mb-2">Ecossistema graao</p>
                <h2 className="font-display text-xl font-bold text-[#1A1A1A] mb-3">
                  Uma infraestrutura, sete camadas integradas.
                </h2>
                <p className="text-sm text-[#5C5C5C] leading-relaxed">
                  Tudo o que sua agência precisa para operar clientes e vender plataforma com marca própria.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleLinkClick('megamenu-white-label-lab', '/', '#white-label-lab')}
                className="mt-6 inline-flex items-center gap-1.5 text-sm font-bold text-[#B8460B] hover:underline underline-offset-4 cursor-pointer"
              >
                <span>Experimentar White Label Lab</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>

            <div className="col-span-9 grid grid-cols-3 gap-x-6 gap-y-4">
              {MEGA_MENU_CATEGORIES.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => handleLinkClick(category.id, '/', category.sectionAnchor)}
                  className="text-left group p-3 rounded-2xl hover:bg-[#F4F4F4] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-display text-sm font-bold text-[#1A1A1A] group-hover:text-[#B8460B] transition-colors">
                      {category.title}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#5C5C5C] opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                  <p className="text-xs text-[#5C5C5C] leading-relaxed mb-2">{category.description}</p>
                  <p className="text-[11px] font-mono text-[#5C5C5C]/80 truncate">
                    {category.items.slice(0, 2).join(' · ')}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div data-lenis-prevent className="lg:hidden pointer-events-auto mt-2 rounded-3xl border border-[#171717]/12 bg-white shadow-2xl max-h-[80vh] overflow-y-auto">
          <nav aria-label="Menu móvel" className="px-4 py-5 space-y-5">
            <div>
              <p className="font-mono text-xs text-[#B8460B] mb-3">Módulos do produto</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {MEGA_MENU_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleLinkClick(cat.id, '/', cat.sectionAnchor)}
                    className="text-left p-3 rounded-xl border border-[#171717]/10 hover:bg-[#F4F4F4] cursor-pointer"
                  >
                    <div className="text-sm font-bold text-[#1A1A1A]">{cat.title}</div>
                    <div className="text-xs text-[#5C5C5C] mt-0.5">{cat.description}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-[#171717]/10 pt-4 grid grid-cols-2 gap-2 text-sm font-semibold">
              <button
                type="button"
                onClick={() => handleLinkClick('para-agencias', '/', '#novo-modelo')}
                className="text-left py-2.5 px-3 rounded-xl hover:bg-[#F4F4F4] text-[#1A1A1A] cursor-pointer"
              >
                Para agências
              </button>
              <button
                type="button"
                onClick={() => handleLinkClick('solucoes', '/', '#segmentos')}
                className="text-left py-2.5 px-3 rounded-xl hover:bg-[#F4F4F4] text-[#1A1A1A] cursor-pointer"
              >
                Soluções
              </button>
              <button
                type="button"
                onClick={() => handleLinkClick('simulador', '/', '#simulador')}
                className="text-left py-2.5 px-3 rounded-xl hover:bg-[#F4F4F4] text-[#1A1A1A] cursor-pointer"
              >
                Simulador
              </button>
              <button
                type="button"
                onClick={() => handleLinkClick('planos', '/', '#planos')}
                className="text-left py-2.5 px-3 rounded-xl hover:bg-[#F4F4F4] text-[#1A1A1A] cursor-pointer"
              >
                Planos
              </button>
            </div>

            <div className="border-t border-[#171717]/10 pt-4 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  openModal('signup');
                }}
                className="w-full py-3 px-5 rounded-full bg-[#FF6B1A] text-[#1A1410] text-sm font-bold cursor-pointer"
              >
                Criar minha plataforma
              </button>
              <a
                href="/login"
                onClick={() => {
                  setMobileOpen(false);
                }}
                className="w-full py-3 px-5 rounded-full border border-[#171717]/15 text-[#1A1A1A] text-sm font-semibold cursor-pointer text-center block"
              >
                Entrar na minha conta
              </a>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
