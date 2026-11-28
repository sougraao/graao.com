# WhatsApp do graao com WuzAPI (WhatsMeow) na VPS da Hostinger

Esta pasta sobe o [WuzAPI](https://github.com/asternic/wuzapi) v1.1.1 numa VPS e liga o graao a ele. O WuzAPI é uma API HTTP em Go sobre a biblioteca [whatsmeow](https://github.com/tulir/whatsmeow), a mesma conexão do WhatsApp Web. Cada subconta conecta o próprio número lendo um QR Code.

## O que está configurado

| Problema comum | O que está configurado |
|---|---|
| Atualização automática para uma versão com bug | Compilado da tag fixa `v1.1.1` do GitHub, nunca de `main`. |
| Reiniciou e pediu QR Code de novo | Sessões e chaves no Postgres, com volume persistente. O whatsmeow reconecta sozinho quando a internet volta. |
| Container travado, mas ainda "vivo" | Healthcheck em `/health` mais **autoheal**, que reinicia o container travado em até ~2 min. |
| Número "conectado" que parou de responder | O graao pergunta ao número a cada 10 min e reinicia a conexão depois de 3 falhas, no máximo uma vez por hora. |
| Webhook perdido com o graao fora do ar | O WuzAPI tenta de novo 6 vezes, com espera crescente (até ~30 min). |
| Webhook apagado ou trocado | O graao confere a cada 10 min e registra de novo, com todos os eventos. |
| Mídia grande derrubando o webhook | `-skipmedia`: o webhook leva só a referência do arquivo, e o graao baixa quando alguém abre. |
| Celular do cliente sem notificações | `WUZAPI_AUTO_PRESENCE=unavailable`: o WhatsApp continua avisando no celular. |
| VPS sem memória | Swap automático e teto de memória no container. |
| Disco cheio | Rotação de logs do Docker, limpeza diária de imagens e `guard-vps.sh` a cada 10 min (85%: limpa o Docker; 92%: backups antigos, guardando os 3 mais novos). |
| Docker parado | `guard-vps.sh` sobe de novo os containers que não estiverem rodando. |
| Ataque ao SSH ou a portas abertas | Firewall (só 22, 80 e 443), fail2ban e atualizações de segurança automáticas (reinício às 04:30, quando necessário). |

## 1. VPS e subdomínio

- Sistema: **Ubuntu 24.04 LTS** puro, sem painel. O **KVM 1** (1 vCPU, 4 GB) atende dezenas de números com o WuzAPI.
- No DNS do domínio, um registro **A** `whatsapp` apontando para o IP da VPS. Na Cloudflare, deixe a nuvem **cinza** (DNS only).
- No firewall do painel da Hostinger (se estiver ativo), libere 22, 80 e 443.

## 2. Instalar

**Pela Hostinger CLI (reinstala a VPS do zero e já sobe o WuzAPI):**

```powershell
node deploy/wuzapi/gerar-post-install.mjs whatsapp.seudominio.com.br > post-install.sh
hostinger vps post-install-scripts create --name wuzapi --content (Get-Content -Raw post-install.sh)
hostinger vps virtual-machines recreate <ID_DA_VPS> --template-id 1077 --post-install-script-id <ID_DO_SCRIPT> --ssh-keys "<sua chave pública>" --wait
```

Reinstalar apaga tudo o que havia na VPS. O andamento fica em `/post_install.log`. O script não leva nenhum segredo: o token de administrador, a chave de criptografia e a senha do banco nascem na própria VPS.

**Numa VPS que já existe:** copie esta pasta para `/opt/wuzapi` e rode `sudo bash /opt/wuzapi/install.sh whatsapp.seudominio.com.br`. Pode rodar de novo para atualizar: não apaga dados e não troca as chaves.

## 3. Ligar o graao

Leia o token na VPS (`sudo grep WUZAPI_ADMIN_TOKEN /opt/wuzapi/.env`) e cadastre na Vercel, em **Settings → Environment Variables**:

```
WUZAPI_BASE_URL    = https://whatsapp.seudominio.com.br
WUZAPI_ADMIN_TOKEN = (o token de administrador)
```

Faça um novo deploy e abra **Agência → Configurações → WhatsApp → Testar servidor**. Cada subconta conecta em **Configurações → WhatsApp → Conectar** e lê o QR Code.

Guarde o `WUZAPI_ADMIN_TOKEN` e a `WUZAPI_GLOBAL_ENCRYPTION_KEY` num cofre de senhas. Sem a chave de criptografia, as sessões do banco não abrem e todo número precisa ler o QR de novo.

Para conferir pela linha de comando (cria uma instância de teste, pede o QR e apaga no fim), preencha as duas variáveis no `.env.local` e rode:

```powershell
npm run smoke:whatsapp
```

## Dia a dia

```bash
cd /opt/wuzapi
docker compose ps                         # todos devem estar "Up (healthy)"
docker compose logs --tail 100 wuzapi     # o que o WuzAPI está fazendo
curl -s localhost:8080/health | jq        # versão e instâncias
ls -lh backups/                           # backups diários do banco (03:30)
```

Painel do próprio WuzAPI: `https://whatsapp.seudominio.com.br/dashboard` (entra com o token de administrador).

**Atualizar o WuzAPI:** troque `WUZAPI_VERSION` no `.env` (depois de testar) e rode `sudo bash install.sh`. O banco é copiado antes.

**Restaurar um backup:**

```bash
cd /opt/wuzapi
docker compose stop wuzapi
gunzip -c backups/wuzapi-AAAAMMDD-HHMM.sql.gz | docker compose exec -T postgres psql -U wuzapi -d wuzapi -q -v ON_ERROR_STOP=1 --single-transaction
docker compose up -d wuzapi
```
