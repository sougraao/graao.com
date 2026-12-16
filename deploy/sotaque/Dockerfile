# O worker do Sotaque: recebe o webhook do WuzAPI, conversa com a OpenAI e responde no WhatsApp.
# Construa a partir da raiz do repositório (o compose já faz isso):
#
#   docker compose -f deploy/sotaque/docker-compose.yml up -d --build
#
# O worker usa só módulos do próprio Node (http, crypto, fs), então a imagem não instala pacotes do npm:
# entram apenas os arquivos que ele importa.
FROM node:24-alpine

ENV NODE_ENV=production TZ=America/Sao_Paulo
RUN apk add --no-cache tzdata
WORKDIR /app

COPY r2-storage.mjs ./
COPY rede/db.mjs ./rede/
COPY sotaque/ ./sotaque/

USER node
EXPOSE 8090
CMD ["node", "sotaque/main.mjs"]
