import React from 'react';
import { Check, Minus, X } from 'lucide-react';
import {
  CAPABILITY_ROWS,
  COMPARED_TOOLS,
  COMPARISON_DATE,
  COST_SCENARIO,
  type ComparedTool,
  type Support,
} from '../data/graaoContent';
import { EditorialReveal } from './ScrollMotion';

const brl = (value: number) =>
  `R$ ${value.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;

const SUPPORT_LABEL: Record<Support, string> = {
  sim: 'Tem',
  parcial: 'Em parte',
  não: 'Não tem',
};

function SupportMark({ value, graao }: { value: Support; graao?: boolean }) {
  if (value === 'sim') {
    return (
      <span
        className={`inline-flex w-7 h-7 rounded-full items-center justify-center ${
          graao ? 'bg-[#FF6B1A] text-[#1A1410]' : 'bg-[#1A1A1A]/8 text-[#1A1A1A]'
        }`}
        title={SUPPORT_LABEL.sim}
      >
        <Check className="w-4 h-4" strokeWidth={2.6} aria-hidden="true" />
        <span className="sr-only">{SUPPORT_LABEL.sim}</span>
      </span>
    );
  }
  if (value === 'parcial') {
    return (
      <span
        className="inline-flex w-7 h-7 rounded-full items-center justify-center border border-dashed border-[#1A1A1A]/30 text-[#5C5C5C]"
        title={SUPPORT_LABEL.parcial}
      >
        <Minus className="w-4 h-4" strokeWidth={2.4} aria-hidden="true" />
        <span className="sr-only">{SUPPORT_LABEL.parcial}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex w-7 h-7 items-center justify-center text-[#1A1A1A]/25" title={SUPPORT_LABEL.não}>
      <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
      <span className="sr-only">{SUPPORT_LABEL.não}</span>
    </span>
  );
}

const CURVE_LEVEL: Record<ComparedTool['curve'], number> = { Baixa: 1, Média: 2, Alta: 3 };

function CurveMeter({ tool }: { tool: ComparedTool }) {
  const level = CURVE_LEVEL[tool.curve];
  return (
    <div>
      <div className="flex items-center gap-1.5 mb-1.5" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={`h-1.5 w-5 rounded-full ${
              n <= level ? (tool.isGraao ? 'bg-[#FF6B1A]' : 'bg-[#1A1A1A]') : 'bg-[#1A1A1A]/12'
            }`}
          />
        ))}
      </div>
      <div className="font-semibold text-[#1A1A1A]">{tool.curve}</div>
      <div className="text-xs text-[#5C5C5C] leading-snug mt-0.5">{tool.curveNote}</div>
    </div>
  );
}

const NOTES = CAPABILITY_ROWS.filter((row) => row.note);

export function CompetitorComparison() {
  const maxCost = Math.max(...COST_SCENARIO.rows.map((row) => row.value));
  const graaoCost = COST_SCENARIO.rows.find((row) => row.isGraao)?.value ?? 0;
  const savings = maxCost - graaoCost;

  const cellBase = 'py-4 px-4 align-top';
  const graaoCell = 'bg-[#FF6B1A]/[0.06]';
  const stickyHead =
    'sticky left-0 z-10 bg-white py-4 pl-4 pr-3 sm:pr-4 sm:pl-6 text-left text-xs sm:text-sm font-semibold text-[#1A1A1A] w-[136px] min-w-[136px] sm:w-auto sm:min-w-[260px] shadow-[1px_0_0_rgba(23,23,23,0.08)]';

  return (
    <section id="comparativo" className="bg-white py-20 lg:py-28 border-b border-[#171717]/9">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
        <EditorialReveal className="max-w-3xl mb-12">
          <p className="font-mono text-xs text-[#B8460B] mb-3">Comparativo</p>
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] text-[#1A1A1A] leading-[1.06] mb-4">
            Uma plataforma no lugar de cinco assinaturas em dólar.
          </h2>
          <p className="text-base sm:text-lg text-[#5C5C5C] leading-relaxed">
            Agências costumam juntar CRM, chatbot, automação e gestão de tarefas, cada um com o seu login, a sua fatura e o
            seu câmbio. Veja o que cada ferramenta faz, quanto custa e quanto tempo leva para aprender.
          </p>
        </EditorialReveal>

        <EditorialReveal>
          <div
            className="rounded-3xl border border-[#171717]/10 overflow-x-auto"
            role="region"
            aria-label="Tabela comparativa entre o graao, GoHighLevel, ClickUp, ManyChat, n8n e Trello"
            tabIndex={0}
          >
            <table className="w-full min-w-[930px] sm:min-w-[1080px] border-collapse text-sm">
              <caption className="sr-only">
                Preço de entrada, forma de cobrança, curva de aprendizado e recursos de cada ferramenta
              </caption>
              <thead>
                <tr className="border-b border-[#171717]/10">
                  <th scope="col" className={`${stickyHead} font-mono text-xs text-[#5C5C5C] font-medium`}>
                    Valores mensais de {COMPARISON_DATE}
                  </th>
                  {COMPARED_TOOLS.map((tool) => (
                    <th
                      key={tool.id}
                      scope="col"
                      className={`${cellBase} text-left min-w-[132px] sm:min-w-[150px] ${tool.isGraao ? graaoCell : ''}`}
                    >
                      <div
                        className={`font-display text-lg font-extrabold tracking-tight ${
                          tool.isGraao ? 'text-[#B8460B]' : 'text-[#1A1A1A]'
                        }`}
                      >
                        {tool.name}
                      </div>
                      <div className="text-xs font-normal text-[#5C5C5C] leading-snug mt-1">{tool.what}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171717]/8">
                <tr>
                  <th scope="row" className={stickyHead}>
                    Preço de entrada
                  </th>
                  {COMPARED_TOOLS.map((tool) => (
                    <td key={tool.id} className={`${cellBase} ${tool.isGraao ? graaoCell : ''}`}>
                      <div
                        className={`font-display text-2xl font-extrabold tracking-tight ${
                          tool.isGraao ? 'text-[#B8460B]' : 'text-[#1A1A1A]'
                        }`}
                      >
                        {tool.entryPrice}
                      </div>
                      <div className="text-xs text-[#5C5C5C] leading-snug mt-1">{tool.entryNote}</div>
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className={stickyHead}>
                    Como cobra
                  </th>
                  {COMPARED_TOOLS.map((tool) => (
                    <td key={tool.id} className={`${cellBase} text-[#1A1A1A] ${tool.isGraao ? `${graaoCell} font-semibold` : ''}`}>
                      {tool.billedBy}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className={stickyHead}>
                    Curva de aprendizado
                  </th>
                  {COMPARED_TOOLS.map((tool) => (
                    <td key={tool.id} className={`${cellBase} ${tool.isGraao ? graaoCell : ''}`}>
                      <CurveMeter tool={tool} />
                    </td>
                  ))}
                </tr>
                {CAPABILITY_ROWS.map((row) => {
                  const noteIndex = NOTES.indexOf(row);
                  return (
                    <tr key={row.label}>
                      <th scope="row" className={`${stickyHead} font-medium`}>
                        {row.label}
                        {noteIndex >= 0 && (
                          <sup className="ml-0.5 font-mono text-[10px] text-[#B8460B]">{noteIndex + 1}</sup>
                        )}
                      </th>
                      {row.values.map((value, idx) => (
                        <td
                          key={COMPARED_TOOLS[idx].id}
                          className={`py-3 px-4 ${COMPARED_TOOLS[idx].isGraao ? graaoCell : ''}`}
                        >
                          <SupportMark value={value} graao={COMPARED_TOOLS[idx].isGraao} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-4 text-xs text-[#5C5C5C]">
            <span className="inline-flex items-center gap-2">
              <SupportMark value="sim" /> Tem
            </span>
            <span className="inline-flex items-center gap-2">
              <SupportMark value="parcial" /> Em parte, com adicional ou montando à mão
            </span>
            <span className="inline-flex items-center gap-2">
              <SupportMark value="não" /> Não tem
            </span>
            <span className="lg:ml-auto font-mono">Role a tabela para o lado para ver todas as ferramentas.</span>
          </div>
        </EditorialReveal>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 mt-16 items-start">
          <EditorialReveal className="lg:col-span-5">
            <p className="font-mono text-xs text-[#B8460B] mb-3">Na ponta do lápis</p>
            <h3 className="font-display text-2xl sm:text-3xl font-extrabold tracking-[-0.03em] text-[#1A1A1A] leading-[1.1] mb-4">
              {COST_SCENARIO.title}: {brl(savings)} a menos por mês.
            </h3>
            <p className="text-sm sm:text-base text-[#5C5C5C] leading-relaxed">
              Mesma operação, três caminhos. As ferramentas separadas ainda deixam de fora sites, cobrança por Pix e a
              sua marca na frente do cliente. No graao, tudo isso está no mesmo login, na mesma fatura e em reais.
            </p>
          </EditorialReveal>

          <EditorialReveal className="lg:col-span-7" delay={0.08}>
            <ul className="space-y-5" aria-label={`Custo mensal: ${COST_SCENARIO.title}`}>
              {COST_SCENARIO.rows.map((row) => (
                <li key={row.label}>
                  <div className="flex items-baseline justify-between gap-4 mb-2">
                    <span className={`font-semibold ${row.isGraao ? 'text-[#B8460B]' : 'text-[#1A1A1A]'}`}>
                      {row.label}
                    </span>
                    <span
                      className={`font-display text-xl sm:text-2xl font-extrabold tracking-tight tabular-nums ${
                        row.isGraao ? 'text-[#B8460B]' : 'text-[#1A1A1A]'
                      }`}
                    >
                      {brl(row.value)}
                      <span className="text-sm font-semibold text-[#5C5C5C]">/mês</span>
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-[#1A1A1A]/6 overflow-hidden" aria-hidden="true">
                    <div
                      className={`h-full rounded-full ${row.isGraao ? 'bg-[#FF6B1A]' : 'bg-[#1A1A1A]/70'}`}
                      style={{ width: `${Math.max(4, (row.value / maxCost) * 100)}%` }}
                    />
                  </div>
                  <p className="text-xs text-[#5C5C5C] mt-2">{row.detail}</p>
                </li>
              ))}
            </ul>
          </EditorialReveal>
        </div>

        <div className="mt-14 pt-6 border-t border-[#171717]/10 text-xs text-[#5C5C5C] leading-relaxed space-y-1.5 max-w-4xl">
          {NOTES.map((row, idx) => (
            <p key={row.label}>
              <sup className="font-mono text-[#B8460B] mr-1">{idx + 1}</sup>
              {row.note}
            </p>
          ))}
          <p>
            Preços públicos dos planos mensais, consultados em {COMPARISON_DATE} nos sites oficiais de cada ferramenta.
            Valores em dólar e euro convertidos a US$ 1 = R$ 5,30 e € 1 = R$ 6,15, mais o IOF de 3,5% da compra
            internacional no cartão; o valor final muda com o câmbio. Os planos anuais dessas ferramentas saem entre 17%
            e 32% mais baratos. A curva de aprendizado é uma avaliação do time do graao com base na documentação pública
            de cada ferramenta. GoHighLevel, ClickUp, ManyChat, n8n e Trello são marcas dos seus donos e não têm relação
            com o graao.
          </p>
        </div>
      </div>
    </section>
  );
}
