// Keyword triggers of Instagram Direct, Messenger and post comments: which words, how to compare them, which words rule a
// message out. Case, accents and the punctuation around the message do not matter.

export const MATCH_STRENGTH = { equals: 4, word: 3, starts: 2, contains: 1 };

const list = value => String(value ?? '').split(/[,\n]/).map(word => word.trim()).filter(Boolean).slice(0, 20);
const edges = /^[\s.,;:!?¡¿"'“”‘’]+|[\s.,;:!?¡¿"'“”‘’]+$/g;
const wordChar = /[\p{L}\p{N}]/u;

/** Lower case, no accents, single spaces, no spaces at the ends. */
export function normalizeText(text) {
  return String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** The rule of a trigger: `keyword` and `exclude` take words separated by commas or lines; without `match`, "contains". */
export function keywordRule(config = {}) {
  return { keywords: list(config.keyword), match: MATCH_STRENGTH[config.match] ? config.match : 'contains', exclude: list(config.exclude) };
}

// The keyword stands as a word of its own at `at`: what comes before and after is not a letter or a digit.
function standsAlone(text, at, size) {
  return !wordChar.test(text[at - 1] || '') && !wordChar.test(text[at + size] || '');
}

function wholeWord(text, word) {
  for (let at = text.indexOf(word); at !== -1; at = text.indexOf(word, at + 1)) if (standsAlone(text, at, word.length)) return true;
  return false;
}

const compare = {
  equals: (text, word) => text.replace(edges, '') === word.replace(edges, ''),
  word: wholeWord,
  starts: (text, word) => text.startsWith(word) && standsAlone(text, 0, word.length),
  contains: (text, word) => text.includes(word)
};

/** Whether `text` matches the trigger, and how strongly: 0 when the trigger has no keywords, up to 4 for "equals". */
export function keywordMatch(config, text) {
  const rule = keywordRule(config), body = normalizeText(text);
  const none = { matched: false, strength: 0, keyword: '' };
  if (rule.exclude.some(word => body.includes(normalizeText(word)))) return none;
  if (!rule.keywords.length) return { matched: true, strength: 0, keyword: '' };
  const keyword = rule.keywords.map(normalizeText).find(word => word && compare[rule.match](body, word));
  return keyword ? { matched: true, strength: MATCH_STRENGTH[rule.match], keyword } : none;
}
