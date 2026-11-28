import React, { useState, useEffect, useMemo } from 'react';
import { RotateCcw, ArrowRight } from 'lucide-react';
import { useBrand } from '../context/BrandContext';
import { trackEvent } from '../utils/analytics';
import { EditorialReveal } from './ScrollMotion';

interface SimulatorParams {
  clients: number;
  monthlyPrice: number;
  setupFee: number;
  newSetups: number;
  operatingCosts: number;
  platformCost: number;
  feePercent: number;
  taxPercent: number;
}

const DEFAULT_PARAMS: SimulatorParams = {
  clients: 15,
  monthlyPrice: 497,
  setupFee: 1200,
  newSetups: 15,
  operatingCosts: 1500,
  platformCost: 900,
  feePercent: 3.5,
  taxPercent: 6,
};

function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

export function RevenueSimulator() {
  const { suggestedTicketFromBuilder, setSuggestedTicketFromBuilder, openModal } = useBrand();
  const [params, setParams] = useState<SimulatorParams>(DEFAULT_PARAMS);
  const [activeScenario, setActiveScenario] = useState<'conservative' | 'current' | 'expansion'>('current');
  const [hasInteracted, setHasInteracted] = useState(false);

  useEffect(() => {
    if (suggestedTicketFromBuilder !== null) {
      setParams((prev) => ({ ...prev, monthlyPrice: suggestedTicketFromBuilder }));
      setSuggestedTicketFromBuilder(null);
      setHasInteracted(true);
    }
  }, [suggestedTicketFromBuilder, setSuggestedTicketFromBuilder]);

  const updateParam = (key: keyof SimulatorParams, rawVal: number) => {
    if (!hasInteracted) {
      setHasInteracted(true);
      trackEvent('revenue_simulator_started');
    }
    const safeVal = Number.isFinite(rawVal) ? Math.max(0, rawVal) : 0;
    setParams((prev) => ({ ...prev, [key]: safeVal }));
  };

  const scenarioMultiplier =
    activeScenario === 'conservative' ? 0.7 : activeScenario === 'expansion' ? 1.4 : 1;

  const effectiveClients = Math.max(0, Math.round(params.clients * scenarioMultiplier));
  const mrr = effectiveClients * params.monthlyPrice;
  const arr = mrr * 12;
  const setupRevenue = params.newSetups * params.setupFee;

  const monthlyVariableCosts =
    mrr * ((params.feePercent + params.taxPercent) / 100) +
    params.operatingCosts +
    params.platformCost;

  const monthlyBalanceAfterCosts = mrr - monthlyVariableCosts;

  const annualGrossWithSetup = arr + setupRevenue;
  const annualCosts =
    annualGrossWithSetup * ((params.feePercent + params.taxPercent) / 100) +
    (params.operatingCosts + params.platformCost) * 12;
  const annualEstimatedBalance = annualGrossWithSetup - annualCosts;

  const netPerClient =
    params.monthlyPrice * (1 - (params.feePercent + params.taxPercent) / 100);
  const fixedMonthlyCosts = params.operatingCosts + params.platformCost;
  const breakEvenClients =
    netPerClient > 0 ? Math.ceil(fixedMonthlyCosts / netPerClient) : null;

  const monthlySeries = useMemo(() => {
    const points: { month: number; cumulativeRevenue: number; cumulativeCosts: number }[] = [];
    for (let m = 1; m <= 12; m++) {
      const grossM = mrr * m + setupRevenue;
      const costM =
        grossM * ((params.feePercent + params.taxPercent) / 100) +
        (params.operatingCosts + params.platformCost) * m;
      points.push({
        month: m,
        cumulativeRevenue: grossM,
        cumulativeCosts: costM,
      });
    }
    return points;
  }, [mrr, setupRevenue, params.feePercent, params.taxPercent, params.operatingCosts, params.platformCost]);

  const maxChartY = Math.max(
    1000,
    ...monthlySeries.map((p) => Math.max(p.cumulativeRevenue, p.cumulativeCosts))
  );

  const hasInvalidRate = params.feePercent + params.taxPercent >= 100;

  const svgW = 560;
  const svgH = 200;
  const padX = 16;
  const padY = 16;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;

  const revenuePoints = monthlySeries
    .map((pt, i) => {
      const x = padX + (i / 11) * plotW;
      const y = padY + plotH - (pt.cumulativeRevenue / maxChartY) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const costPoints = monthlySeries
    .map((pt, i) => {
      const x = padX + (i / 11) * plotW;
      const y = padY + plotH - (pt.cumulativeCosts / maxChartY) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <section id="simulador" className="bg-[#FAFAFA] py-20 lg:py-28 border-b border-[#171717]/9">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
        <EditorialReveal className="max-w-3xl mb-12">
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] text-[#1A1A1A] leading-[1.06] mb-4">
            Quanto sua agência poderia faturar vendendo tecnologia?
          </h2>
          <p className="text-base sm:text-lg text-[#5C5C5C] leading-relaxed">
            Explore diferentes possibilidades de comercialização da plataforma utilizando sua própria estratégia de preços e premissas de custos.
          </p>
        </EditorialReveal>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 rounded-3xl bg-white border border-[#171717]/10 p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#171717]/8">
              <h3 className="font-display text-base font-bold text-[#1A1A1A]">
                Parâmetros da simulação
              </h3>
              <button
                type="button"
                onClick={() => {
                  setParams(DEFAULT_PARAMS);
                  setActiveScenario('current');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5C5C5C] hover:text-[#1A1A1A] px-2.5 py-1.5 rounded-full hover:bg-[#F4F4F4] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar</span>
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="sim-clients" className="font-bold text-[#1A1A1A]">
                  Quantidade de clientes ativos
                </label>
                <span className="font-mono font-semibold text-[#B8460B] tabular-nums">
                  {params.clients} clientes
                </span>
              </div>
              <input
                id="sim-clients"
                type="range"
                min={1}
                max={150}
                value={params.clients}
                onChange={(e) => updateParam('clients', Number(e.target.value))}
                className="w-full accent-[#FF6B1A] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="sim-price" className="font-bold text-[#1A1A1A]">
                  Mensalidade média por cliente (BRL)
                </label>
                <input
                  id="sim-price-num"
                  aria-label="Valor da mensalidade média em reais"
                  type="number"
                  min={0}
                  max={10000}
                  value={params.monthlyPrice}
                  onChange={(e) => updateParam('monthlyPrice', Number(e.target.value))}
                  className="w-24 px-2.5 py-1 text-right font-mono text-xs rounded-lg border border-[#171717]/15 bg-[#FAFAFA] tabular-nums"
                />
              </div>
              <input
                id="sim-price"
                type="range"
                min={97}
                max={2500}
                step={10}
                value={Math.min(2500, params.monthlyPrice)}
                onChange={(e) => updateParam('monthlyPrice', Number(e.target.value))}
                className="w-full accent-[#FF6B1A] cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sim-setup-fee" className="block text-xs font-bold text-[#1A1A1A] mb-1">
                  Taxa de implantação (R$)
                </label>
                <input
                  id="sim-setup-fee"
                  type="number"
                  min={0}
                  max={50000}
                  value={params.setupFee}
                  onChange={(e) => updateParam('setupFee', Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-[#171717]/15 bg-[#FAFAFA] tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="sim-new-setups" className="block text-xs font-bold text-[#1A1A1A] mb-1">
                  Implantações no ano
                </label>
                <input
                  id="sim-new-setups"
                  type="number"
                  min={0}
                  max={500}
                  value={params.newSetups}
                  onChange={(e) => updateParam('newSetups', Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-[#171717]/15 bg-[#FAFAFA] tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sim-op-cost" className="block text-xs font-bold text-[#1A1A1A] mb-1">
                  Custos operacionais/mês
                </label>
                <input
                  id="sim-op-cost"
                  type="number"
                  min={0}
                  max={100000}
                  value={params.operatingCosts}
                  onChange={(e) => updateParam('operatingCosts', Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-[#171717]/15 bg-[#FAFAFA] tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="sim-plat-cost" className="block text-xs font-bold text-[#1A1A1A] mb-1">
                  Custo plataforma/mês
                </label>
                <input
                  id="sim-plat-cost"
                  type="number"
                  min={0}
                  max={100000}
                  value={params.platformCost}
                  onChange={(e) => updateParam('platformCost', Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-[#171717]/15 bg-[#FAFAFA] tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sim-fees" className="block text-xs font-bold text-[#1A1A1A] mb-1">
                  Taxas de meio pgto (%)
                </label>
                <input
                  id="sim-fees"
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={params.feePercent}
                  onChange={(e) => updateParam('feePercent', Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-[#171717]/15 bg-[#FAFAFA] tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="sim-taxes" className="block text-xs font-bold text-[#1A1A1A] mb-1">
                  Impostos estimados (%)
                </label>
                <input
                  id="sim-taxes"
                  type="number"
                  min={0}
                  max={60}
                  step={0.5}
                  value={params.taxPercent}
                  onChange={(e) => updateParam('taxPercent', Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-[#171717]/15 bg-[#FAFAFA] tabular-nums"
                />
              </div>
            </div>

            {hasInvalidRate && (
              <p role="alert" className="text-xs text-[#C81E4B] bg-[#FDEBEF] border border-[#C81E4B]/25 rounded-xl p-2.5">
                A soma de taxas e impostos atingiu 100% ou mais. Ajuste os percentuais para simular um cenário válido.
              </p>
            )}
          </div>

          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-3xl bg-[#111111] text-white p-6 sm:p-7 border border-[#171717]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-white/10">
                <div>
                  <div className="font-mono text-xs text-[#A6A6A6]">Comparação de cenários</div>
                  <div className="text-sm font-semibold text-white mt-0.5">
                    Simulando {effectiveClients} clientes recorrentes
                  </div>
                </div>
                <div className="inline-flex p-1 rounded-full bg-[#262626]" role="tablist" aria-label="Cenários financeiros">
                  {[
                    { id: 'conservative', label: 'Conservador (-30%)' },
                    { id: 'current', label: 'Cenário atual' },
                    { id: 'expansion', label: 'Expansão (+40%)' },
                  ].map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      role="tab"
                      aria-selected={activeScenario === sc.id}
                      onClick={() => setActiveScenario(sc.id as typeof activeScenario)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        activeScenario === sc.id
                          ? 'bg-[#FF6B1A] text-[#1A1410]'
                          : 'text-[#A6A6A6] hover:text-white'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 my-6">
                <div className="p-4 rounded-2xl bg-[#1C1C1C] border border-white/10">
                  <div className="text-xs text-[#A6A6A6]">Faturamento recorrente (MRR)</div>
                  <div className="font-display text-2xl sm:text-3xl font-extrabold text-[#FF6B1A] mt-1 tabular-nums">
                    {formatBRL(mrr)}
                  </div>
                  <div className="text-[11px] font-mono text-[#A6A6A6] mt-1">Por mês</div>
                </div>

                <div className="p-4 rounded-2xl bg-[#1C1C1C] border border-white/10">
                  <div className="text-xs text-[#A6A6A6]">Faturamento anual (ARR)</div>
                  <div className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1 tabular-nums">
                    {formatBRL(arr)}
                  </div>
                  <div className="text-[11px] font-mono text-[#A6A6A6] mt-1">Recorrência × 12</div>
                </div>

                <div className="p-4 rounded-2xl bg-[#1C1C1C] border border-white/10">
                  <div className="text-xs text-[#A6A6A6]">Receita de implantação</div>
                  <div className="font-display text-2xl sm:text-3xl font-extrabold text-[#1FE5F0] mt-1 tabular-nums">
                    {formatBRL(setupRevenue)}
                  </div>
                  <div className="text-[11px] font-mono text-[#A6A6A6] mt-1">Pontual (não recorrente)</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pb-6 border-b border-white/10">
                <div className="p-3 rounded-xl bg-[#1C1C1C]">
                  <span className="text-[#A6A6A6]">Saldo mensal após custos</span>
                  <div className="font-mono text-sm font-semibold text-white mt-1 tabular-nums">
                    {formatBRL(monthlyBalanceAfterCosts)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#1C1C1C]">
                  <span className="text-[#A6A6A6]">Saldo acumulado 12 meses</span>
                  <div className="font-mono text-sm font-semibold text-white mt-1 tabular-nums">
                    {formatBRL(annualEstimatedBalance)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#1C1C1C]">
                  <span className="text-[#A6A6A6]">Ponto de equilíbrio estimado</span>
                  <div className="font-mono text-sm font-semibold text-white mt-1 tabular-nums">
                    {breakEvenClients !== null ? `${breakEvenClients} clientes` : 'Não calculável'}
                  </div>
                </div>
              </div>

              <div className="mt-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="text-xs font-bold text-white">
                    Projeção acumulada em 12 meses (Receita bruta vs. Custos informados)
                  </div>
                  <div className="flex items-center gap-4 text-[11px] font-mono text-[#A6A6A6]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-0.5 bg-[#FF6B1A] inline-block" />
                      Receita acumulada
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-0.5 bg-[#1FE5F0] inline-block" />
                      Custos e impostos
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#1C1C1C] border border-white/8 p-3">
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    className="w-full h-44"
                    role="img"
                    aria-label={`Gráfico de projeção acumulada em 12 meses chegando a ${formatBRL(annualGrossWithSetup)} de faturamento bruto ilustrativo`}
                  >
                    {[0.25, 0.5, 0.75, 1].map((ratio) => {
                      const y = padY + plotH * (1 - ratio);
                      return (
                        <line
                          key={ratio}
                          x1={padX}
                          y1={y}
                          x2={svgW - padX}
                          y2={y}
                          stroke="rgba(255,255,255,0.08)"
                          strokeDasharray="3 3"
                        />
                      );
                    })}
                    <polyline fill="none" stroke="#1FE5F0" strokeWidth="2" points={costPoints} />
                    <polyline fill="none" stroke="#FF6B1A" strokeWidth="2.5" points={revenuePoints} />
                  </svg>
                  <div className="flex justify-between px-2 text-[10px] font-mono text-[#A6A6A6]">
                    <span>Mês 01</span>
                    <span>Mês 04</span>
                    <span>Mês 08</span>
                    <span>Mês 12 ({formatBRL(annualGrossWithSetup)})</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <p className="text-xs text-[#5C5C5C] leading-relaxed max-w-xl">
                Simulação ilustrativa. Os resultados dependem da sua estratégia comercial, custos, impostos, taxas, aquisição e retenção de clientes.
              </p>
              <button
                type="button"
                onClick={() => {
                  trackEvent('revenue_simulator_completed', { clients: effectiveClients });
                  openModal('signup', `Simulação: ${effectiveClients} clientes a ${formatBRL(params.monthlyPrice)}/mês`);
                }}
                className="inline-flex items-center gap-2 px-6 min-h-[48px] rounded-full bg-[#FF6B1A] text-[#1A1410] text-xs sm:text-sm font-bold hover:bg-[#FF7F38] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Quero construir minha receita recorrente</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
