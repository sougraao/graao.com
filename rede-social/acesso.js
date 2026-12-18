const base = '/rede-social';
const modes = {
  cadastro: { title: 'Crie sua conta', description: 'Escolha um nome para o seu perfil.', submit: 'Criar conta' },
  recuperar: { title: 'Recupere sua senha', description: 'Informe o e-mail que você usou para criar a conta.', submit: 'Enviar link' },
  'nova-senha': { title: 'Crie uma nova senha', description: 'Escolha uma nova senha para acessar o graao.', submit: 'Salvar senha' }
};
const mode = location.pathname.replace(/\/$/, '').split('/').at(-1);
const byId = id => document.getElementById(id);
const form = byId('access-form');
const google = byId('google-form');
const status = byId('form-status');
const password = byId('password');
const toggle = byId('password-toggle');
const submit = byId('submit-button');
const layout = modes[mode];

function visibility(id, display) {
  const field = byId(id);
  field.hidden = !display;
  const input = field.querySelector('input');
  input.disabled = !display;
  input.required = display;
}

if (layout) {
  byId('access-title').textContent = layout.title;
  byId('access-description').textContent = layout.description;
  document.title = layout.title + ' · graao';
  form.action = base + '/auth/' + mode;
  submit.textContent = layout.submit;
  visibility('name-field', mode === 'cadastro');
  visibility('email-field', mode !== 'nova-senha');
  visibility('password-field', mode !== 'recuperar');
  password.autocomplete = 'new-password';
  password.minLength = 8;
  password.placeholder = 'Use 8 caracteres ou mais';
  byId('password-hint').hidden = mode === 'recuperar';
  byId('forgot-link').hidden = true;
  byId('google-options').hidden = mode !== 'cadastro';
  byId('switch-prompt').textContent = mode === 'cadastro' ? 'Já tem conta?' : '';
  byId('switch-link').textContent = 'Voltar para entrar';
  byId('switch-link').href = base;
}

toggle.addEventListener('click', () => {
  const show = password.type === 'password';
  password.type = show ? 'text' : 'password';
  toggle.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
  toggle.setAttribute('aria-pressed', String(show));
});

function report(message, failed = false) {
  status.hidden = !message;
  status.textContent = message;
  status.toggleAttribute('data-error', failed);
}

const notices = {
  link: 'Se o endereço estiver cadastrado, você receberá um link para recuperar a senha.',
  cadastro: 'Confira seu e-mail para confirmar a conta.',
  senha: 'Senha salva. Entre com sua nova senha.',
  senha_longa: 'Use uma senha mais curta. O limite é de 72 bytes.',
  entrada: 'Confira o e-mail e a senha antes de tentar novamente.',
  confirmar: 'Confirme a conta pelo e-mail antes de entrar.',
  retorno: 'O link expirou ou foi aberto em outro navegador. Solicite um novo link.',
  google: 'A entrada com Google está indisponível no momento.',
  config: 'A autenticação ainda está sendo configurada.',
  limite: 'Aguarde um pouco antes de tentar de novo.',
  convite: 'O graao é só para quem recebe convite. Abra o link do seu convite para criar a conta.',
  falha: 'Não foi possível completar a solicitação. Tente novamente.'
};

const query = new URLSearchParams(location.search);
const failure = query.get('erro'), success = query.get('ok');
if (failure || success) report(notices[failure || success] || notices.falha, Boolean(failure));

async function send(event) {
  event.preventDefault();
  const current = event.currentTarget;
  const button = current.querySelector('button[type="submit"]');
  button.disabled = true;
  report('');
  try {
    const response = await fetch(current.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(current))),
    });
    const result = await response.json();
    if (response.ok && result.url) location.assign(result.url);
    else {
      const code = result.erro || result.ok;
      report(notices[code] || notices.falha, !response.ok);
      if (response.ok && current === form) form.reset();
    }
  } catch {
    report(notices.falha, true);
  } finally {
    button.disabled = false;
  }
}

form.addEventListener('submit', send);
google.addEventListener('submit', send);
