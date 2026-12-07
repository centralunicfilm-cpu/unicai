# UNIC AI (Worker `unic-ai`)

Ponte entre o site e a ModelsLab. A chave e a senha ficam só no Cloudflare.
É independente do `unicfilm-relay` (chat e galeria).

## Segredos

Rode nesta pasta. O valor é pedido no terminal e não aparece no código.

    npx wrangler secret put MODELSLAB_API_KEY
    npx wrangler secret put TEAM_PASSWORD

`TEAM_PASSWORD` é a senha única da equipe, com 8 caracteres ou mais. Para trocar,
rode o comando de novo: a senha antiga para de funcionar para todos.

## Limites

Em `wrangler.toml`: `MAX_SIMULTANEAS`, `IMAGENS_DIA`, `VIDEOS_DIA` e `AUDIOS_DIA`, somando a equipe toda. Depois de mudar: `npx wrangler deploy`.
