# UNIC AI (Worker `unic-ai`)

Ponte entre o site e a ModelsLab, e a Runware no GPT Image 2.6. As chaves e a senha ficam só no Cloudflare.
É independente do `unicfilm-relay` (chat e galeria).

## Segredos

Rode nesta pasta. O valor é pedido no terminal e não aparece no código.

    npx wrangler secret put MODELSLAB_API_KEY
    npx wrangler secret put TEAM_PASSWORD
    npx wrangler secret put RUNWARE_API_KEY

`RUNWARE_API_KEY` liga o GPT Image 2.6, que é cobrado por imagem na conta da Runware.
Sem ela, só esse modelo fica desligado.

`TEAM_PASSWORD` é a senha única da equipe, com 8 caracteres ou mais. Para trocar,
rode o comando de novo: a senha antiga para de funcionar para todos.

## Limites

Em `wrangler.toml`: `MAX_SIMULTANEAS`, `IMAGENS_DIA`, `VIDEOS_DIA` e `AUDIOS_DIA`, e `GPT_DIA` e `MAX_GPT` para o GPT Image 2.6, somando a equipe toda. Depois de mudar: `npx wrangler deploy`.

## Fila

Todo pedido entra na fila e é enviado pelo próprio Worker quando há vaga, na ordem de chegada.
Continua mesmo com o site fechado. O GPT Image 2.6 tem vagas e fila separadas. Cabem 30 pedidos em cada fila.

## Galeria

O que alguém publica aparece para todos que têm a senha da equipe. Mostra os 100 mais recentes.

## Arquivos

- `unic-ai-midias`: imagens, vídeos e áudios gerados, no arquivo original. Não apaga sozinho.
- `unic-ai-arquivos`: fotos e áudios enviados para gerar. Apaga em 1 dia.

## Histórico

Cada pessoa tem o seu, ligado ao e-mail da conta no site. Quem tem a senha da equipe e
usa o mesmo e-mail vê o mesmo histórico. Aparecem os 200 itens mais recentes de cada tipo.

## Falhas

Painel Admin do site, em "Falhas da UNIC AI": últimas 100, guardadas por 30 dias.
O código mostrado na mensagem de erro é o mesmo da lista. Também aparecem no
Cloudflare (Worker `unic-ai`, aba de logs) ou ao vivo com `npx wrangler tail unic-ai`.
