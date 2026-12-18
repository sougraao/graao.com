# Entrada da rede social do graao

O login público usa o Supabase que o graao já utiliza. A rede social e o Gestor usam sessões distintas no navegador. Depois de confirmar o e-mail ou entrar com Google, o membro chega ao portal da comunidade configurada.

## Prévia local

Copie a URL e a chave publicável do projeto Supabase da rede social para `rede-social/.env.local`, usando `GRAAO_SOCIAL_SUPABASE_URL` e `GRAAO_SOCIAL_SUPABASE_PUBLISHABLE_KEY`. A prévia usa a comunidade fictícia em memória.

```powershell
npm install
node --env-file-if-exists=rede-social/.env.local scripts/rede-social-demo.mjs --login
```

Abra [o login local](http://127.0.0.1:4178/rede-social).

## O jogo A agência

O jogo mora fora deste repositório e abre num iframe em `/agencia`, só para quem entrou na rede. `GRAAO_REDE_JOGO` guarda o endereço dele (`https`, nunca o do próprio graao); vazia, a página e o item do menu não aparecem.

Na prévia local, suba o jogo na pasta dele com `npm start` e depois a rede:

```powershell
node scripts/rede-social-demo.mjs --rede
```

Entre com `rafa@exemplo.test` e qualquer senha, e abra [a página do jogo](http://localhost:4179/agencia).

## Supabase e Google

O projeto é `vqrexhlvfsjnzlazrosx`. O arquivo `supabase/config.toml` nesta pasta registra os retornos de produção e da prévia, além dos retornos do Gestor. Antes de aplicá-lo de novo, confira se a lista ainda inclui os endereços que já estão no painel.

- O site usa o provedor Google configurado no [Supabase existente](https://supabase.com/dashboard/project/vqrexhlvfsjnzlazrosx/auth/providers), com retorno do provedor em `https://vqrexhlvfsjnzlazrosx.supabase.co/auth/v1/callback`.
- Configure [SMTP próprio](https://supabase.com/dashboard/project/vqrexhlvfsjnzlazrosx/auth/smtp) com remetente autorizado antes de cadastrar pessoas externas à organização. Teste confirmação e recuperação pelo navegador em que a pessoa iniciou o pedido. O navegador mantém o verificador PKCE para concluir a troca.
- As variáveis `GRAAO_SOCIAL_*` identificam as configurações da rede social. O login usa uma chave publicável, e o Gestor continua com sua autorização própria.

## Troca dos domínios

1. O domínio `gestordenegocios.graao.com` já está associado ao projeto Vercel atual. No DNS autoritativo (Cloudflare), confirme os valores na Vercel e adicione os registros abaixo. Verifique o domínio e aguarde o HTTPS. Acrescente `https://gestordenegocios.graao.com/api/auth/callback/google` aos retornos permitidos do **Supabase do Gestor** mantendo também o retorno anterior durante a transição.
2. Abra o Gestor no novo endereço e teste o Google, a abertura de `/app` e os portais de clientes. Mantenha as URLs antigas usadas por portais, links públicos, integrações e webhooks até validar separadamente cada migração.
3. Em produção, configure `GRAAO_SOCIAL_WORKSPACE` e `GRAAO_SOCIAL_COMMUNITY` com os identificadores de uma subconta dedicada e de uma comunidade pública e gratuita. Confirme que `www.graao.com/rede-social` funciona antes da troca, incluindo a chegada ao portal depois do login.
4. Retire o redirecionamento atual de `graao.com` para `www.graao.com` e ative `GRAAO_SOCIAL_APEX=1`. A raiz e `/login` abrirão a rede social. Os acessos a `/app` e `/painel` no domínio principal serão encaminhados para o Gestor com os parâmetros da URL preservados.
5. Para reverter a entrada principal durante a transição, desative `GRAAO_SOCIAL_APEX` na hospedagem e restaure a implantação anterior, se necessário.

| Tipo | Nome na zona graao.com | Valor |
| --- | --- | --- |
| CNAME (somente DNS) | gestordenegocios | `3e36d775de635ca7.vercel-dns-017.com` |
| TXT adicional | _vercel | `vc-domain-verify=gestordenegocios.graao.com,566dd60c084274963c15` |

A foto é de [Vitaly Gariev no Unsplash](https://unsplash.com/photos/rioA77g2-XU).

## Identidade visual

| Cor | Hexadecimal |
| --- | --- |
| Lavanda | `#CBBEF0` |
| Azul | `#BFD8EE` |
| Rosa | `#F8D1E1` |
| Creme | `#FFF4E2` |
| Ardósia | `#7E8A97` |

O logotipo usa Varela Round. A interface e os menus usam PT Sans. Textos, publicações e recados usam Arimo. As fontes e suas licenças estão em `media/fonts/`.
