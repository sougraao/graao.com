// Testimonials about a community (Depoimentos): one per member, written by who has access, seen by others only after
// the team or a moderator approves it. They live in the group's data of the community document (data.testimonials)
// and give no points. A testimonial shows while its author is still in the group (a member who left or was banned
// stops showing; one who comes back shows again).
import { randomUUID } from 'node:crypto';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const firstName = name => String(name || '').trim().split(/\s+/)[0] || 'Membro';
const newest = (a, b) => String(b.created).localeCompare(String(a.created));
const inGroup = (data, row) => { const member = data.members?.[row.authorId]; return Boolean(member) && member.status !== 'banned'; };
/** The approved testimonials whose author is still in the group, newest first. */
const approvedOf = data => (data.testimonials || []).filter(row => row.status === 'approved' && inGroup(data, row)).sort(newest);

/** Write or rewrite the member's testimonial: a rewrite goes back to the review queue. */
export function writeTestimonial(data, memberId, body, at = new Date().toISOString()) {
  const text = typeof body === 'string' ? body.trim().slice(0, 600) : '';
  if (!text) fail('Escreva o depoimento.');
  data.testimonials ||= [];
  const mine = data.testimonials.find(row => row.authorId === memberId);
  if (mine) {
    Object.assign(mine, { body: text, status: 'pending' });
    delete mine.reviewedAt;
    return mine;
  }
  const row = { id: randomUUID(), authorId: memberId, body: text, created: at, status: 'pending' };
  data.testimonials.push(row);
  return row;
}

export function removeTestimonial(data, memberId) {
  data.testimonials = (data.testimonials || []).filter(row => row.authorId !== memberId);
}

/** Approve or refuse one testimonial (the team, or a moderator of the group). */
export function reviewTestimonial(data, id, decision, at = new Date().toISOString()) {
  const row = (data.testimonials || []).find(item => item.id === id) || fail('Depoimento não encontrado.', 404);
  Object.assign(row, { status: decision === 'reject' ? 'rejected' : 'approved', reviewedAt: at });
  return row;
}

export const testimonialCount = data => approvedOf(data).length;

/** What a member sees: the approved ones, their own (with its status) and, for a moderator, the queue. */
export function testimonialsView(data, names, viewer, { moderator = false } = {}) {
  const approved = approvedOf(data), mine = (data.testimonials || []).find(row => row.authorId === viewer);
  return {
    approved: approved.map(row => ({ id: row.id, memberId: row.authorId, name: names.get(row.authorId) || 'Membro', photo: names.photoOf?.(row.authorId) || '', body: row.body, created: row.created, mine: row.authorId === viewer })),
    mine: mine ? { body: mine.body, status: mine.status } : null,
    pending: moderator ? (data.testimonials || []).filter(row => row.status === 'pending' && inGroup(data, row)).sort(newest)
      .map(row => ({ id: row.id, name: names.get(row.authorId) || 'Membro', body: row.body, created: row.created })) : [],
    count: approved.length
  };
}

/** What a visitor sees before entering: up to 3, the text and the first name only. */
export const visitorTestimonials = (data, names) => approvedOf(data).slice(0, 3).map(row => ({ name: firstName(names.get(row.authorId)), body: row.body }));

/** The team's list in Moderação: pending first, then the newest. */
export const adminTestimonials = (data, names) => (data.testimonials || []).filter(row => inGroup(data, row))
  .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || newest(a, b))
  .map(row => ({ id: row.id, name: names.get(row.authorId) || 'Membro', body: row.body, created: row.created, status: row.status }));
