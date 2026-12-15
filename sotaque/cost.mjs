// Custo estimado de cada chamada à OpenAI, em milionésimos de dólar (micros). Vai para cost_micros da mensagem e do
// uso do dia, e soma no teto mensal da plataforma (SOTAQUE_ORCAMENTO_MENSAL_USD).
//
// Preços da página de preços da OpenAI, consultada em 15/12/2026 (camada Standard). Confira de novo ao trocar de modelo.
// US$ 1 por milhão de tokens é 1 micro por token, então as tabelas por token já estão em micros por token.
const PER_TOKEN = {
  'gpt-6-luna': { input: 0.10, output: 0.50 },
  'gpt-5.4-mini': { input: 0.75, output: 4.50 },
  'gpt-audio-1.5': { input: 2.50, output: 10.00, audioInput: 32.00, audioOutput: 64.00 },
  'gpt-4o-mini-tts': { input: 0.60, output: 0, audioOutput: 12.00 }, // desliga em 06/01/2027
};
const PER_MINUTE = { // US$ por minuto de áudio transcrito
  'gpt-transcribe': 0.0045,
  'gpt-4o-transcribe': 0.006, // desliga em 26/02/2027
  'gpt-4o-mini-transcribe': 0.003, // desliga em 26/02/2027
};
const PER_CHARACTER = { 'tts-1': 15.00 / 1e6, 'tts-1-hd': 30.00 / 1e6 }; // US$ por caractere; desligam em 06/01/2027

const base = model => String(model || '').replace(/-\d{4}-\d{2}-\d{2}$/, ''); // snapshots custam como o modelo

/** Micros inteiros. Modelo fora das tabelas custa 0 (e aparece no log do worker como custo zero). */
export function costMicros({ model, inputTokens = 0, outputTokens = 0, audioInputTokens = 0, audioOutputTokens = 0, audioSeconds = 0, characters = 0 }) {
  const name = base(model);
  let usd = 0;
  const tokens = PER_TOKEN[name];
  if (tokens) {
    usd += (inputTokens * tokens.input + outputTokens * tokens.output
      + audioInputTokens * (tokens.audioInput || 0) + audioOutputTokens * (tokens.audioOutput || 0)) / 1e6;
  }
  if (PER_MINUTE[name]) usd += (audioSeconds / 60) * PER_MINUTE[name];
  if (PER_CHARACTER[name]) usd += characters * PER_CHARACTER[name];
  return Math.round(usd * 1e6);
}
