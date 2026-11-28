import React, { useState, useRef } from 'react';
import {
  RotateCcw,
  Upload,
  Monitor,
  Smartphone,
  LayoutDashboard,
  Kanban,
  MessageSquare,
  Calendar,
  Workflow,
  LogIn,
  Globe,
  UserCheck,
  ArrowRight,
  Trash2,
  Sun,
  Moon,
  Check,
} from 'lucide-react';
import { useBrand, BRAND_COLOR_PRESETS, getContrastInk } from '../context/BrandContext';
import { trackEvent } from '../utils/analytics';
import { EditorialReveal } from './ScrollMotion';

type LabScreenId =
  | 'dashboard'
  | 'crm'
  | 'conversas'
  | 'agenda'
  | 'automacoes'
  | 'login'
  | 'aplicativo'
  | 'portal';

const LAB_SCREENS: { id: LabScreenId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'crm', label: 'CRM', icon: Kanban },
  { id: 'conversas', label: 'Conversas', icon: MessageSquare },
  { id: 'agenda', label: 'Agenda', icon: Calendar },
  { id: 'automacoes', label: 'Automações', icon: Workflow },
  { id: 'login', label: 'Tela de login', icon: LogIn },
  { id: 'aplicativo', label: 'Aplicativo', icon: Smartphone },
  { id: 'portal', label: 'Portal do cliente', icon: UserCheck },
];

const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
const MAX_LOGO_BYTES = 1024 * 1024; // 1 MB

export function WhiteLabelLab() {
  const { config, updateConfig, resetConfig, openModal } = useBrand();
  const [activeScreen, setActiveScreen] = useState<LabScreenId>('dashboard');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const ensureLabStarted = () => {
    if (!started) {
      setStarted(true);
      trackEvent('white_label_lab_started');
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setUploadError('Formato inválido. Use PNG, JPG, WEBP ou SVG.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setUploadError('O arquivo deve ter no máximo 1 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        ensureLabStarted();
        updateConfig({ logoDataUrl: reader.result });
        trackEvent('white_label_logo_added');
      } else {
        setUploadError('Não foi possível ler a imagem selecionada.');
      }
    };
    reader.onerror = () => {
      setUploadError('Falha ao processar o arquivo localmente.');
    };
    reader.readAsDataURL(file);
  };

  const isDarkPreview = config.themeMode === 'dark';
  const primaryInk = getContrastInk(config.primaryColor);
  const displayAgency = config.agencyName.trim() || 'Sua Agência';

  const previewBg = isDarkPreview ? 'bg-[#111111] text-[#F5F5F5]' : 'bg-[#FAFAFA] text-[#1A1A1A]';
  const previewCard = isDarkPreview
    ? 'bg-[#1C1C1C] border-white/10 text-[#F5F5F5]'
    : 'bg-white border-[#171717]/10 text-[#1A1A1A]';
  const previewMuted = isDarkPreview ? 'text-[#A6A6A6]' : 'text-[#5C5C5C]';
  const previewBorder = isDarkPreview ? 'border-white/10' : 'border-[#171717]/10';

  const renderBrandBadge = (compact = false) => (
    <div className="flex items-center gap-2.5 min-w-0">
      {config.logoDataUrl ? (
        <img
          src={config.logoDataUrl}
          alt={`Logotipo de ${displayAgency}`}
          className={`${compact ? 'h-6 w-6' : 'h-7 w-7'} rounded-md object-contain bg-white/90 p-0.5 shrink-0`}
        />
      ) : (
        <span
          className={`${
            compact ? 'w-6 h-6 text-[11px]' : 'w-7 h-7 text-xs'
          } rounded-md flex items-center justify-center font-display font-extrabold shrink-0 transition-colors`}
          style={{ backgroundColor: config.primaryColor, color: primaryInk }}
        >
          {displayAgency.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="font-display text-sm font-bold truncate">{displayAgency}</span>
    </div>
  );

  return (
    <section id="white-label-lab" className="bg-[#FAFAFA] py-20 lg:py-28 border-b border-[#171717]/9">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
        <EditorialReveal className="max-w-3xl mb-12">
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] text-[#1A1A1A] leading-[1.06] mb-4">
            A tecnologia é nossa. A marca é sua.
          </h2>
          <p className="text-base sm:text-lg text-[#5C5C5C] leading-relaxed">
            Imagine seus clientes acessando uma plataforma completa com o nome, as cores e a identidade visual da sua agência. Não precisa apenas imaginar. Experimente agora.
          </p>
        </EditorialReveal>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Controls Panel */}
          <div className="lg:col-span-4 rounded-3xl bg-white border border-[#171717]/10 p-5 sm:p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-[#171717]/8 pb-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#1A1A1A]">
                  Personalize em tempo real
                </h3>
                <p className="text-xs text-[#5C5C5C] mt-0.5">Processamento local no navegador</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetConfig();
                  setUploadError(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5C5C5C] hover:text-[#1A1A1A] px-2.5 py-1.5 rounded-full hover:bg-[#F4F4F4] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar</span>
              </button>
            </div>

            <div>
              <label htmlFor="wl-agency-name" className="block text-xs font-bold text-[#1A1A1A] mb-1.5">
                Nome da sua agência
              </label>
              <input
                id="wl-agency-name"
                type="text"
                maxLength={36}
                value={config.agencyName}
                onChange={(e) => {
                  ensureLabStarted();
                  updateConfig({ agencyName: e.target.value });
                }}
                placeholder="Ex: Agência Horizonte"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#171717]/15 bg-[#FAFAFA] text-[#1A1A1A] focus:bg-white transition-colors"
              />
            </div>

            <div>
              <label htmlFor="wl-domain" className="block text-xs font-bold text-[#1A1A1A] mb-1.5">
                Domínio ilustrativo
              </label>
              <div className="flex items-center rounded-xl border border-[#171717]/15 bg-[#FAFAFA] px-3 py-2 text-xs font-mono text-[#5C5C5C]">
                <Globe className="w-3.5 h-3.5 mr-2 shrink-0" />
                <input
                  id="wl-domain"
                  type="text"
                  maxLength={48}
                  value={config.customDomain}
                  onChange={(e) => {
                    ensureLabStarted();
                    updateConfig({ customDomain: e.target.value });
                  }}
                  className="w-full bg-transparent text-[#1A1A1A] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-bold text-[#1A1A1A] mb-2">
                Paleta da plataforma
              </span>
              <div className="flex flex-wrap gap-2 mb-3">
                {BRAND_COLOR_PRESETS.map((preset) => {
                  const active =
                    config.primaryColor.toLowerCase() === preset.primary.toLowerCase() &&
                    config.secondaryColor.toLowerCase() === preset.secondary.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        ensureLabStarted();
                        updateConfig({
                          primaryColor: preset.primary,
                          secondaryColor: preset.secondary,
                        });
                        trackEvent('white_label_color_changed', { preset: preset.id });
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'border-[#1A1A1A] bg-[#F4F4F4] text-[#1A1A1A]'
                          : 'border-[#171717]/12 bg-white text-[#5C5C5C] hover:border-[#171717]/30'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: preset.primary }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#171717]/12 bg-[#FAFAFA] text-xs cursor-pointer">
                  <span className="text-[#5C5C5C]">Cor principal</span>
                  <input
                    type="color"
                    aria-label="Selecionar cor principal"
                    value={config.primaryColor}
                    onChange={(e) => {
                      ensureLabStarted();
                      updateConfig({ primaryColor: e.target.value });
                      trackEvent('white_label_color_changed', { preset: 'custom_primary' });
                    }}
                    className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#171717]/12 bg-[#FAFAFA] text-xs cursor-pointer">
                  <span className="text-[#5C5C5C]">Cor secundária</span>
                  <input
                    type="color"
                    aria-label="Selecionar cor secundária"
                    value={config.secondaryColor}
                    onChange={(e) => {
                      ensureLabStarted();
                      updateConfig({ secondaryColor: e.target.value });
                      trackEvent('white_label_color_changed', { preset: 'custom_secondary' });
                    }}
                    className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <div>
              <span className="block text-xs font-bold text-[#1A1A1A] mb-1.5">
                Logotipo opcional (local)
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={handleLogoUpload}
                className="sr-only"
                id="wl-logo-upload"
              />
              <div className="flex items-center gap-2">
                <label
                  htmlFor="wl-logo-upload"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-[#171717]/25 bg-[#FAFAFA] hover:bg-[#F4F4F4] text-xs font-semibold text-[#1A1A1A] transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{config.logoDataUrl ? 'Trocar logotipo' : 'Enviar logotipo (PNG, SVG, JPG)'}</span>
                </label>
                {config.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      updateConfig({ logoDataUrl: null });
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    aria-label="Remover logotipo"
                    className="p-2.5 rounded-xl border border-[#171717]/15 text-[#5C5C5C] hover:text-[#C81E4B] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              {uploadError && (
                <p role="alert" className="text-xs text-[#C81E4B] mt-1.5">
                  {uploadError}
                </p>
              )}
              <p className="text-[11px] text-[#5C5C5C] mt-1.5">
                Sua imagem permanece apenas no seu navegador e não é enviada a servidores.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#171717]/8">
              <div>
                <span className="block text-[11px] font-semibold text-[#5C5C5C] mb-1.5">Tema da interface</span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#F4F4F4]">
                  <button
                    type="button"
                    onClick={() => updateConfig({ themeMode: 'light' })}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                      config.themeMode === 'light' ? 'bg-white text-[#1A1A1A] shadow-sm' : 'text-[#5C5C5C]'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>Claro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateConfig({ themeMode: 'dark' })}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                      config.themeMode === 'dark' ? 'bg-[#111111] text-white shadow-sm' : 'text-[#5C5C5C]'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>Escuro</span>
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-semibold text-[#5C5C5C] mb-1.5">Visualização</span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#F4F4F4]">
                  <button
                    type="button"
                    onClick={() => setViewportMode('desktop')}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                      viewportMode === 'desktop' ? 'bg-white text-[#1A1A1A] shadow-sm' : 'text-[#5C5C5C]'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Desktop</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewportMode('mobile')}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                      viewportMode === 'mobile' ? 'bg-white text-[#1A1A1A] shadow-sm' : 'text-[#5C5C5C]'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Mobile</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Live Preview */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 preview-scroll" role="tablist" aria-label="Áreas da plataforma white label">
              {LAB_SCREENS.map((screen) => {
                const Icon = screen.icon;
                const active = activeScreen === screen.id;
                return (
                  <button
                    key={screen.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      ensureLabStarted();
                      setActiveScreen(screen.id);
                      if (screen.id === 'aplicativo') setViewportMode('mobile');
                      trackEvent('white_label_preview_changed', { screen: screen.id });
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#1A1A1A] text-white border-[#1A1A1A]'
                        : 'bg-white text-[#5C5C5C] border-[#171717]/10 hover:text-[#1A1A1A]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{screen.label}</span>
                  </button>
                );
              })}
            </div>

            <div
              className={`rounded-3xl border border-[#171717]/15 bg-white shadow-sm overflow-hidden transition-all duration-300 mx-auto w-full ${
                viewportMode === 'mobile' ? 'max-w-[390px]' : 'max-w-full'
              }`}
            >
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#F4F4F4] border-b border-[#171717]/10">
                <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#171717]/15" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#171717]/15" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#171717]/15" />
                </div>
                <div className="flex-1 max-w-md mx-auto px-3 py-1 rounded-full bg-white border border-[#171717]/8 text-[11px] font-mono text-[#5C5C5C] truncate text-center">
                  https://{config.customDomain || 'app.suaagencia.com.br'}
                </div>
                <span className="text-[10px] font-mono text-[#5C5C5C] hidden sm:inline shrink-0">
                  Demonstração
                </span>
              </div>

              <div className={`${previewBg} min-h-[440px] transition-colors duration-300`}>
                {activeScreen === 'login' ? (
                  <div className="min-h-[440px] flex items-center justify-center p-6">
                    <div className={`w-full max-w-sm rounded-2xl border p-6 sm:p-7 ${previewCard}`}>
                      <div className="mb-6">{renderBrandBadge()}</div>
                      <h4 className="font-display text-lg font-bold mb-1">
                        Acesse sua plataforma
                      </h4>
                      <p className={`text-xs mb-5 ${previewMuted}`}>
                        Ambiente exclusivo para clientes de {displayAgency}.
                      </p>
                      <div className="space-y-3 mb-5">
                        <div>
                          <div className={`text-[11px] mb-1 ${previewMuted}`}>E-mail corporativo</div>
                          <div className={`px-3 py-2 rounded-xl border text-xs ${previewBorder}`}>
                            equipe@clienteexemplo.com.br
                          </div>
                        </div>
                        <div>
                          <div className={`text-[11px] mb-1 ${previewMuted}`}>Senha</div>
                          <div className={`px-3 py-2 rounded-xl border text-xs ${previewBorder}`}>
                            ••••••••••••
                          </div>
                        </div>
                      </div>
                      <div
                        className="w-full py-2.5 rounded-full text-center text-xs font-bold transition-colors"
                        style={{ backgroundColor: config.primaryColor, color: primaryInk }}
                      >
                        Entrar no ambiente {displayAgency}
                      </div>
                      <div className={`mt-4 text-center text-[11px] ${previewMuted}`}>
                        Domínio conectado: {config.customDomain}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className={`flex ${viewportMode === 'mobile' ? 'flex-col' : 'flex-row'} min-h-[440px]`}>
                    {viewportMode === 'desktop' ? (
                      <aside className={`w-52 shrink-0 border-r ${previewBorder} p-4 flex flex-col justify-between`}>
                        <div>
                          <div className="mb-6">{renderBrandBadge()}</div>
                          <div className="space-y-1">
                            {LAB_SCREENS.slice(0, 5).map((item) => {
                              const Icon = item.icon;
                              const isCurr = activeScreen === item.id;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => setActiveScreen(item.id)}
                                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                                    isCurr ? '' : `${previewMuted} hover:opacity-80`
                                  }`}
                                  style={
                                    isCurr
                                      ? { backgroundColor: config.primaryColor, color: primaryInk }
                                      : undefined
                                  }
                                >
                                  <Icon className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{item.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className={`pt-4 border-t ${previewBorder} text-[11px] ${previewMuted}`}>
                          Subconta: Clínica Lúmen (Demo)
                        </div>
                      </aside>
                    ) : (
                      <div className={`flex items-center justify-between px-4 py-3 border-b ${previewBorder}`}>
                        {renderBrandBadge(true)}
                        <span
                          className="px-2.5 py-0.5 rounded-full text-[10px] font-bold"
                          style={{ backgroundColor: config.primaryColor, color: primaryInk }}
                        >
                          {LAB_SCREENS.find((s) => s.id === activeScreen)?.label}
                        </span>
                      </div>
                    )}

                    <div className="flex-1 p-5 sm:p-6 overflow-x-auto">
                      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                        <div>
                          <div className={`text-[11px] font-mono ${previewMuted}`}>
                            {displayAgency} · Dados ilustrativos
                          </div>
                          <h4 className="font-display text-lg font-bold">
                            {LAB_SCREENS.find((s) => s.id === activeScreen)?.label}
                          </h4>
                        </div>
                        <span
                          className="px-3.5 py-1.5 rounded-full text-xs font-bold"
                          style={{ backgroundColor: config.primaryColor, color: primaryInk }}
                        >
                          Nova ação
                        </span>
                      </div>

                      {activeScreen === 'dashboard' && (
                        <div className="space-y-4">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {[
                              { label: 'Oportunidades ativas', val: '42', sub: 'Funil principal' },
                              { label: 'Conversas respondidas', val: '128', sub: 'WhatsApp + Webchat' },
                              { label: 'Agendamentos da semana', val: '19', sub: 'Agenda confirmada' },
                            ].map((kpi) => (
                              <div key={kpi.label} className={`p-3.5 rounded-2xl border ${previewCard}`}>
                                <div className={`text-[11px] ${previewMuted}`}>{kpi.label}</div>
                                <div className="font-display text-2xl font-extrabold mt-1 tabular-nums">{kpi.val}</div>
                                <div className={`text-[11px] mt-1 ${previewMuted}`}>{kpi.sub}</div>
                              </div>
                            ))}
                          </div>
                          <div className={`p-4 rounded-2xl border ${previewCard}`}>
                            <div className="text-xs font-bold mb-3">Atividade recente na subconta</div>
                            <div className="space-y-2.5 text-xs">
                              {[
                                'Agente de IA qualificou novo lead vindo da página de diagnóstico',
                                'Lembrete automático de consulta enviado via WhatsApp',
                                'Proposta comercial movida para etapa de assinatura',
                              ].map((row) => (
                                <div key={row} className={`flex items-center justify-between gap-2 pb-2 border-b last:border-0 last:pb-0 ${previewBorder}`}>
                                  <span>{row}</span>
                                  <Check className="w-3.5 h-3.5 shrink-0" style={{ color: config.primaryColor }} />
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {activeScreen === 'crm' && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {[
                            { stage: 'Novo contato', items: ['Fernanda Lima · R$ 1.800', 'Grupo Vanguarda · R$ 3.200'] },
                            { stage: 'Em negociação', items: ['Odonto Prime · R$ 2.500'] },
                            { stage: 'Proposta enviada', items: ['Casa Bela · R$ 4.100'] },
                          ].map((col) => (
                            <div key={col.stage} className={`p-3 rounded-2xl border ${previewCard}`}>
                              <div className="flex items-center justify-between text-xs font-bold mb-2.5">
                                <span>{col.stage}</span>
                                <span className={`font-mono text-[11px] ${previewMuted}`}>{col.items.length}</span>
                              </div>
                              <div className="space-y-2">
                                {col.items.map((card) => (
                                  <div key={card} className={`p-2.5 rounded-xl border text-xs ${previewBorder}`}>
                                    {card}
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {activeScreen === 'conversas' && (
                        <div className={`rounded-2xl border p-4 space-y-3 ${previewCard}`}>
                          <div className={`flex items-center justify-between pb-2.5 border-b ${previewBorder} text-xs`}>
                            <span className="font-bold">Rafael Mendes · WhatsApp</span>
                            <span className={`font-mono text-[11px] ${previewMuted}`}>Atendido com IA + Equipe</span>
                          </div>
                          <div className="space-y-2 text-xs">
                            <div className={`p-2.5 rounded-xl border max-w-[85%] ${previewBorder}`}>
                              Olá! Gostaria de saber os horários para uma avaliação esta semana.
                            </div>
                            <div
                              className="p-2.5 rounded-xl max-w-[85%] ml-auto font-medium"
                              style={{ backgroundColor: config.primaryColor, color: primaryInk }}
                            >
                              Olá, Rafael! Temos horários na quinta às 10h00 ou sexta às 15h30. Qual prefere?
                            </div>
                          </div>
                        </div>
                      )}

                      {activeScreen === 'agenda' && (
                        <div className={`rounded-2xl border p-4 space-y-2.5 ${previewCard}`}>
                          {[
                            { time: '09:30', title: 'Reunião de alinhamento · Cliente Demo', status: 'Confirmado' },
                            { time: '14:00', title: 'Apresentação de proposta · Varejo Sul', status: 'Lembrete enviado' },
                            { time: '16:30', title: 'Onboarding subconta · Novo cliente', status: 'Agendado' },
                          ].map((slot) => (
                            <div key={slot.time} className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${previewBorder} text-xs`}>
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="font-mono font-bold tabular-nums">{slot.time}</span>
                                <span className="truncate">{slot.title}</span>
                              </div>
                              <span
                                className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0"
                                style={{ backgroundColor: config.secondaryColor, color: getContrastInk(config.secondaryColor) }}
                              >
                                {slot.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {activeScreen === 'automacoes' && (
                        <div className={`rounded-2xl border p-4 space-y-3 ${previewCard}`}>
                          {[
                            { step: '01. Gatilho', desc: 'Novo lead preenchido no formulário da landing page' },
                            { step: '02. Ação IA', desc: 'Agente envia boas-vindas no WhatsApp e qualifica perfil' },
                            { step: '03. CRM', desc: 'Cria oportunidade no pipeline e notifica responsável' },
                          ].map((node, i) => (
                            <div key={node.step} className="flex items-start gap-3 text-xs">
                              <span
                                className="px-2.5 py-1 rounded-full font-mono text-[11px] font-bold shrink-0"
                                style={{ backgroundColor: config.primaryColor, color: primaryInk }}
                              >
                                {node.step}
                              </span>
                              <div className={`flex-1 p-2.5 rounded-xl border ${previewBorder}`}>
                                {node.desc}
                                {i < 2 && <div className={`text-[10px] mt-1 ${previewMuted}`}>Conectado ao próximo bloco</div>}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {activeScreen === 'aplicativo' && (
                        <div className="space-y-3">
                          <div className={`p-4 rounded-2xl border ${previewCard}`}>
                            <div className="text-xs font-bold mb-1">Acesso móvel com sua identidade</div>
                            <p className={`text-xs ${previewMuted}`}>
                              Seus clientes acompanham conversas, notificações e agenda pelo navegador mobile ou PWA configurada com o ícone de {displayAgency}.
                            </p>
                          </div>
                          <div className="grid grid-cols-2 gap-2.5 text-xs">
                            <div className={`p-3 rounded-2xl border ${previewCard}`}>
                              <div className="font-bold">Inbox rápida</div>
                              <div className={`text-[11px] mt-1 ${previewMuted}`}>3 conversas aguardando</div>
                            </div>
                            <div className={`p-3 rounded-2xl border ${previewCard}`}>
                              <div className="font-bold">Agenda hoje</div>
                              <div className={`text-[11px] mt-1 ${previewMuted}`}>4 compromissos</div>
                            </div>
                          </div>
                        </div>
                      )}

                      {activeScreen === 'portal' && (
                        <div className={`rounded-2xl border p-4 space-y-3 ${previewCard}`}>
                          <div className="text-xs font-bold">
                            Portal exclusivo do cliente · {displayAgency}
                          </div>
                          <p className={`text-xs ${previewMuted}`}>
                            Ambiente onde o cliente final acompanha relatórios, cursos, faturas e solicitações em um único endereço.
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                            <div className={`p-3 rounded-xl border ${previewBorder}`}>
                              <div className="font-semibold">Materiais & Treinamentos</div>
                              <div className={`text-[11px] mt-0.5 ${previewMuted}`}>Área de membros liberada</div>
                            </div>
                            <div className={`p-3 rounded-xl border ${previewBorder}`}>
                              <div className="font-semibold">Faturas & Contratos</div>
                              <div className={`text-[11px] mt-0.5 ${previewMuted}`}>Pix e cartão configurados</div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-3xl bg-[#111111] text-white p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-bold text-white">
                  Gostou de ver sua marca aqui?
                </h3>
                <p className="text-xs sm:text-sm text-[#A6A6A6] mt-0.5">
                  Você pode levar o nome e as cores testadas acima para iniciar sua conta na graao.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  trackEvent('white_label_lab_completed', { theme: config.themeMode });
                  openModal('signup', `Identidade selecionada no laboratório: ${displayAgency}`);
                }}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-[#FF6B1A] text-[#1A1410] text-xs sm:text-sm font-bold hover:bg-[#FF7F38] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Transformar essa demonstração na minha plataforma</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
