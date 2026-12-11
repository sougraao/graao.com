// O convite, única porta de entrada da rede: o código, quem convidou e os convites de cada pessoa.
const CODE = /^[2-9a-hjkmnp-z]{10}$/;

/** O código escrito pela pessoa, sozinho ou dentro do link inteiro. Devolve '' quando não é um código. */
export function readCode(value) {
  if (typeof value !== 'string' || value.length > 300) return '';
  const text = value.trim().toLowerCase().replace(/^(?:https?:\/\/)?(?:www\.)?graao\.com\/convite\//, '').replace(/[/?#].*$/, '');
  return CODE.test(text) ? text : '';
}

/** `open`: os 5 convites de cada pessoa já valem. Os do lote inicial e os reservados valem sempre. */
export function makeInvites({ db, open = false }) {
  return {
    async view(code) {
      const clean = readCode(code);
      return clean ? db.rpc('go_rede_invite_view', { p_code: clean, p_open: open }) : null;
    },
    async of(person) {
      const rows = await db.rpc('go_rede_invites_of', { p_person: person.id });
      return { open, items: rows.map(row => ({ code: row.code, usedAt: row.used_at, guest: row.guest })) };
    },
  };
}
