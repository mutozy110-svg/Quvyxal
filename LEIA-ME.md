# QUVYXAL Online

Arquivos: `server.js` (servidor, sem dependências), `package.json` e `QUVYXAL_online.html` (o jogo já adaptado). Deixe os três na mesma pasta.

## Testar no PC
1. Instale o Node.js 18+ e rode `node server.js` na pasta.
2. Abra `http://localhost:3000`. No celular (mesmo Wi-Fi): `http://IP-DO-PC:3000`.

## Colocar na internet (ex.: Render, grátis)
1. Suba a pasta num repositório do GitHub.
2. Render → New → Web Service → conecte o repositório. Start Command: `node server.js`. Build Command: vazio.
3. Todos entram pelo endereço que o Render der (`https://seu-jogo.onrender.com`). No plano grátis o servidor dorme quando parado; o primeiro acesso demora ~30 s.

## O que já funciona
- Ver outros jogadores em tempo real (nome, nível, vida, classe, skin), separados por sala (Servidor 1 a 5, no menu da engrenagem).
- Chat global da sala.
- Troca: `/TradeNome` → escolha até 5 itens → a outra pessoa recebe o pedido e, ao aceitar, os itens passam para ela.

## Ainda NÃO é compartilhado
Monstros, bosses, mercado, drops e o save continuam locais em cada aparelho. Como o save é do cliente, dá para trapacear; num MMO sério o servidor precisa virar a autoridade do jogo (próximo passo).
