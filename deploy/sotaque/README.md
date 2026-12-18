# Sotaque na VPS

O worker do Sotaque roda num container ao lado do WuzAPI (`deploy/wuzapi`), na mesma VPS. Ele recebe as mensagens
do chip do Sotaque pelo webhook, conversa com a OpenAI, grava tudo no banco da rede (Supabase) e os áudios num
bucket privado do R2. O site (Vercel) só mostra a página `/sotaque`, as preferências e o perfil.

```
WhatsApp ─▶ WuzAPI ──webhook──▶ sotaque-worker ──▶ Supabase (go_sotaque_*)
                  ◀──respostas──        │        ──▶ R2 privado (aluno/, tutor/)
                                         └───────▶ OpenAI
```

- Sem porta aberta para fora: o WuzAPI chama `http://sotaque-worker:8090/wuzapi/<segredo>` pela rede `wuzapi_default`.
- O autoheal do compose do WuzAPI reinicia o worker se `GET /saude` falhar 3 vezes.
- A página **Plataforma** do graao mostra o batimento, a fila, as respostas incertas, o WhatsApp e o custo do mês.

Nada de chave, número ou id de instância neste repositório: tudo fica no `.env` da VPS e nas variáveis da Vercel.

## Roteiro

### 1. Criar o bucket privado

No painel da Cloudflare, em R2, crie um bucket só para o Sotaque (por exemplo `graao-sotaque`). Deixe o acesso
público **desligado**: os áudios só abrem por link assinado de 10 minutos. Crie também um token de API do R2 só para
esse bucket (Object Read & Write, aplicado só a ele) e use as credenciais dele no `.env` do worker. As credenciais R2
do graao abrem todos os buckets e não vão para a VPS.

### 2. Aplicar o prazo de guarda dos áudios

```bash
node --env-file=.env.local scripts/sotaque-r2-ciclo.mjs
```

Com `SOTAQUE_R2_BUCKET` no `.env.local`, o script grava as regras do bucket: `aluno/` some em 90 dias e `tutor/` em 30,
como diz a Política de Privacidade.

### 3. Criar a instância do Sotaque no WuzAPI e conectar o chip

O Sotaque usa um chip próprio, separado dos WhatsApps das agências. Na VPS, crie a instância com o token de
administrador (gere um token novo para ela com `openssl rand -hex 24`):

```bash
curl -sS -X POST http://127.0.0.1:8080/admin/users \
  -H "Authorization: $WUZAPI_ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"sotaque","token":"<token da instância>","events":"Message"}'
```

Use o nome `sotaque`: o graao só mexe nas instâncias com o nome das próprias subcontas. Depois conecte e leia o QR com
o celular do chip:

```bash
curl -sS -X POST http://127.0.0.1:8080/session/connect -H 'Token: <token da instância>' \
  -H 'Content-Type: application/json' -d '{"Subscribe":["Message"],"Immediate":true}'
curl -sS http://127.0.0.1:8080/session/qr -H 'Token: <token da instância>'
```

O campo `QRCode` é uma imagem em data URL: cole na barra do navegador para ver e escaneie em **Aparelhos conectados**.

### 4. Apontar o webhook para o worker

```bash
curl -sS -X POST http://127.0.0.1:8080/webhook -H 'Token: <token da instância>' \
  -H 'Content-Type: application/json' \
  -d '{"webhookurl":"http://sotaque-worker:8090/wuzapi/<SOTAQUE_WEBHOOK_SECRET>","events":["Message"]}'
```

O mesmo segredo vai em `SOTAQUE_WEBHOOK_SECRET` no `.env` do worker. Webhook com segredo errado recebe 401.

### 5. Banco de produção

O worker tem uma chave própria do banco, que só abre o Sotaque. A `GO_STORAGE_KEY` do graao abre a rede e o Gestor
inteiro e fica só na Vercel. Gere a chave do worker e o hash dela:

```bash
openssl rand -hex 32                       # vai em SOTAQUE_CHAVE_BANCO no .env do worker
printf '%s' '<a chave>' | sha256sum        # vai no lugar de GO_SOTAQUE_KEY_SHA256
```

No Supabase de produção, aplique `supabase/migrations/20261215120000_go_sotaque.sql`,
`supabase/migrations/20261218120000_go_sotaque_chave.sql` e depois `supabase/provision-sotaque.sql`, com o hash no
lugar de `GO_SOTAQUE_KEY_SHA256` (só na hora de rodar, sem gravar o hash no repositório). Se aplicar pelo conector
(apply_migration), ele grava a migração com a hora do momento: acerte a versão em
`supabase_migrations.schema_migrations` para bater com o nome de cada arquivo. Para trocar a chave do worker, gere outra,
rode o `provision-sotaque.sql` com o novo hash e reinicie o worker.

### 6. Subir o worker

```bash
cd /caminho/do/graao.com
cp deploy/sotaque/.env.example deploy/sotaque/.env   # e preencha
docker compose -f deploy/sotaque/docker-compose.yml up -d --build
docker compose -f deploy/sotaque/docker-compose.yml ps    # healthy em até 1 minuto
docker compose -f deploy/sotaque/docker-compose.yml logs --tail=50
```

O compose do WuzAPI precisa estar no ar antes (a rede `wuzapi_default` é dele). Os logs não levam conteúdo de mensagem
nem número de telefone.

Para atualizar: `git pull` e o mesmo `up -d --build`.

### 7. Ligar na Vercel

Nas variáveis de produção: `GRAAO_SOTAQUE=1`, `SOTAQUE_WHATSAPP_NUMERO` (só dígitos, com 55), `SOTAQUE_R2_BUCKET` e
`SOTAQUE_ORCAMENTO_MENSAL_USD` (o mesmo teto do worker). Faça um novo deploy. A página `/sotaque` aparece no menu
da rede.

### 8. Testar com um membro de verdade

1. Em graao.com/sotaque, marque o consentimento e clique em **Ligar meu WhatsApp**.
2. Mande o código pelo botão **Abrir o WhatsApp**. O Sotaque confirma e começa o nivelamento.
3. Responda o nivelamento, mande um áudio em inglês e confira a resposta, a correção e o áudio do tutor.
4. Na página, confira o nível estimado, a conversa e o link **Ouvir o áudio**.
5. Na Plataforma, o cartão **Sotaque** deve mostrar batimento recente e WhatsApp conectado.
6. Mande `sair` e confira que a página volta a oferecer a ligação.

## Quando algo dá errado

| Sintoma | Onde olhar |
|---|---|
| Ninguém recebe resposta | `docker compose ... logs`, cartão Sotaque na Plataforma (batimento e fila) |
| "WhatsApp do Sotaque desconectado" | Leia o QR de novo (passo 3) |
| Respostas incertas | O envio passou do tempo: a pessoa pode ter recebido. O worker não repete para não duplicar |
| Custo perto do teto | Plataforma. No teto, o tutor pausa e avisa cada pessoa uma vez |
