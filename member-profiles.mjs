// A conta única do membro (etapa 2 da comunidade nostálgica): os campos do perfil, reaproveitado em todos os portais.
// Só validação; as linhas ficam em store.profiles (member-profiles-store.mjs).

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const str = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

/** Os campos que a própria pessoa edita, limpos. */
export function cleanProfileInput(input = {}) {
  const name = str(input.name, 80) || fail('Escreva o seu nome.');
  const link = str(input.link, 300);
  if (link && !/^https:\/\/[^\s"'<>]+$/i.test(link)) fail('Use um link que comece com https://.');
  const interests = (Array.isArray(input.interests) ? input.interests : []).map(item => str(item, 30)).filter(Boolean);
  if (interests.length > 5) fail('Escolha até 5 interesses.');
  return { name, headline: str(input.headline, 120), city: str(input.city, 60), occupation: str(input.occupation, 60), interests, link, wallOpen: input.wallOpen !== false };
}

/** O que outra pessoa pode ver da conta: nunca o id nem o e-mail. */
export const publicProfile = profile => ({ name: profile.name, photo: profile.photo || '', headline: profile.headline || '', city: profile.city || '',
  occupation: profile.occupation || '', interests: profile.interests || [], link: profile.link || '', wallOpen: profile.wallOpen !== false });

export const membershipStatuses = ['active', 'requested', 'pending'];
