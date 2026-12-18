// Roteiro de prints do artigo agendas/calendario-unificado. A demo semeada não tem itens com data:
// o primeiro passo cria alguns no mês corrente (agendamento, tarefas, fatura, oportunidade e evento) e recarrega.
const mes = () => new Date().toISOString().slice(0, 7);
const dia = n => `${mes()}-${String(n).padStart(2, '0')}`;

async function semearComData(page) {
  await page.evaluate(async dias => {
    const workspace = new URLSearchParams(location.search).get('workspace');
    const salvar = async (key, data) => {
      const r = await fetch(`/api/action?workspace=${workspace}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'save', key, data }) });
      if (!r.ok) throw new Error(`${key}: ${r.status} ${await r.text()}`);
    };
    const { state } = await (await fetch(`/api/state?workspace=${workspace}`)).json();
    const contato = nome => state.contacts.find(c => c.name === nome)?.id;
    await salvar('appointments', { title: 'Avaliação · Ana Beatriz', contactId: contato('Ana Beatriz Souza'), start: `${dias.consulta}T13:00:00.000Z`, end: `${dias.consulta}T14:00:00.000Z`, status: 'Confirmed' });
    await salvar('appointments', { title: 'Retorno · Diego', contactId: contato('Diego Almeida'), start: `${dias.retorno}T17:30:00.000Z`, end: `${dias.retorno}T18:00:00.000Z`, status: 'Confirmed' });
    await salvar('tasks', { title: 'Confirmar horários da semana', contactId: '', due: dias.tarefa, done: false });
    await salvar('tasks', { title: 'Enviar orçamento do clareamento', contactId: contato('Camila Ribeiro'), due: dias.orcamento, done: false });
    await salvar('invoices', { title: 'Lentes de contato dental', contactId: contato('Eduarda Nunes'), value: 1800, due: dias.fatura, status: 'Open' });
    await salvar('eventPlans', { title: 'Semana do sorriso', eventDate: dias.evento });
  }, { consulta: dia(9), retorno: dia(11), tarefa: dia(10), orcamento: dia(16), fatura: dia(18), evento: dia(24) });
  await page.reload({ waitUntil: 'networkidle' });
}

export default {
  grupo: 'agendas',
  artigo: 'calendario-unificado',
  subconta: 'Clínica Sorriso Leve',
  rota: '#calendars',
  passos: [
    { nome: 'mes', acao: semearComData, espera: 900, destacar: '.agenda-bar' },
    { nome: 'gantt', acao: async page => { await page.locator('[data-agenda-view="gantt"]').click(); }, espera: 900, destacar: '[data-gantt="agenda"]' },
    { nome: 'abrir', acao: async page => {
      await page.locator('[data-gantt="agenda"] [data-gantt-open]').filter({ hasText: 'Semana do sorriso' }).first().click();
      await page.waitForURL(/#marketing\/events/);
    }, espera: 1200, destacar: '.page-head' },
  ],
};
