import { randomBytes } from 'node:crypto';
/** Support code of a request: Vercel's own id (only on Vercel, and only if it is plain) so it finds the line in the platform logs; else 12 random hex. */
export const requestIdOf = (req, isVercel) => {
  const given = String(req.headers['x-vercel-id'] || '');
  return isVercel && /^[A-Za-z0-9:_.-]{1,64}$/.test(given) ? given : randomBytes(6).toString('hex');
};
