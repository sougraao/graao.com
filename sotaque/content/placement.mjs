// O banco próprio do nivelamento do Sotaque: escrito para o graao, sem questão copiada de prova ou de concorrente.
// `answer` é o índice (a partir de 0) da opção certa. As cenas descrevem imagens próprias (scripts/sotaque-imagens.mjs);
// enquanto a imagem não existe, a cena vai em texto.
import { existsSync } from 'node:fs';

export const SELF_LEVELS = [
  { label: 'Sei pouco ou quase nada', band: 'A1' },
  { label: 'Básico: entendo frases simples', band: 'A2' },
  { label: 'Intermediário: converso com algum esforço', band: 'B1' },
  { label: 'Avançado: converso com facilidade', band: 'B2' },
];

export const QUESTIONS = [
  { id: 'a1-1', band: 'A1', prompt: 'Complete: "My sister ___ a nurse."', options: ['are', 'is', 'am'], answer: 1 },
  { id: 'a1-2', band: 'A1', prompt: 'Qual destas palavras é um dia da semana?', options: ['Kitchen', 'Yellow', 'Tuesday'], answer: 2 },
  { id: 'a1-3', band: 'A1', prompt: 'Complete: "I ___ tea every morning."', options: ['drink', 'drinks', 'drinking'], answer: 0 },
  { id: 'a1-4', band: 'A1', prompt: 'O que você diz ao conhecer alguém?', options: ['See you yesterday', 'Nice to meet you', 'I am fine thanks you'], answer: 1 },
  { id: 'a2-1', band: 'A2', prompt: 'Complete: "Last Sunday we ___ to my grandma\'s house."', options: ['go', 'gone', 'went'], answer: 2 },
  { id: 'a2-2', band: 'A2', prompt: 'Complete: "There aren\'t ___ eggs in the fridge."', options: ['any', 'some', 'no'], answer: 0 },
  { id: 'a2-3', band: 'A2', prompt: 'Qual pergunta está certa?', options: ['Where you study?', 'Where does you study?', 'Where do you study?'], answer: 2 },
  { id: 'a2-4', band: 'A2', prompt: 'Complete: "This bag is ___ than the black one."', options: ['cheaper', 'more cheap', 'cheapest'], answer: 0 },
  { id: 'b1-1', band: 'B1', prompt: 'Complete: "I\'ve worked at this company ___ 2021."', options: ['for', 'since', 'during'], answer: 1 },
  { id: 'b1-2', band: 'B1', prompt: 'Complete: "If the bus is late, I ___ a taxi."', options: ['will take', 'would took', 'took'], answer: 0 },
  { id: 'b1-3', band: 'B1', prompt: 'Em "They called off the party", called off quer dizer…', options: ['adiaram', 'cancelaram', 'organizaram'], answer: 1 },
  { id: 'b1-4', band: 'B1', prompt: 'Complete: "She asked me what time the shop ___."', options: ['does open', 'opened', 'open did'], answer: 1 },
  { id: 'b2-1', band: 'B2', prompt: 'Complete: "When we got to the cinema, the film ___."', options: ['has already started', 'already starts', 'had already started'], answer: 2 },
  { id: 'b2-2', band: 'B2', prompt: 'Qual frase está certa?', options: ['I wish I had left earlier.', 'I wish I have left earlier.', 'I wish I leave earlier yesterday.'], answer: 0 },
  { id: 'b2-3', band: 'B2', prompt: '"He\'s on the fence about the job offer" quer dizer que ele está…', options: ['animado', 'em dúvida', 'irritado'], answer: 1 },
  { id: 'b2-4', band: 'B2', prompt: 'Complete: "Not only ___ the deadline, but he also lost the files."', options: ['he missed', 'did he miss', 'he did miss'], answer: 1 },
];

const folder = new URL('./imagens/', import.meta.url);
export const SCENES = [
  { id: 'feira', file: 'feira.jpg',
    caption_en: 'A busy street market in the morning: fruit stalls, a vendor weighing bananas, a child holding a balloon, light rain starting.',
    text_pt: 'Uma feira de rua de manhã: bancas de frutas, um feirante pesando bananas, uma criança com um balão e uma chuva fina começando.' },
  { id: 'escritorio', file: 'escritorio.jpg',
    caption_en: 'A small office: a printer jammed with paper, two coworkers laughing, a plant on the window, a clock showing nine.',
    text_pt: 'Um escritório pequeno: uma impressora engasgada com papel, dois colegas rindo, uma planta na janela e um relógio marcando nove horas.' },
  { id: 'praia', file: 'praia.jpg',
    caption_en: 'A windy beach in the afternoon: a kite stuck in a palm tree, a dog running, people packing a picnic.',
    text_pt: 'Uma praia com vento à tarde: uma pipa presa num coqueiro, um cachorro correndo e pessoas guardando um piquenique.' },
].map(scene => ({ ...scene, available: existsSync(new URL(scene.file, folder)) }));

export const imagePath = scene => `sotaque/content/imagens/${scene.file}`;

export const TALK = [
  'Tell me about your work or your studies. What does a normal day look like for you?',
  'What would you like to do with your English in the next six months? Why?',
];
