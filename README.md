# IoT Challenge — SENAI (Equipe 2 / TENIN)

Jogo educacional multiplayer: 4 equipes, roleta, votação coletiva, ranking em tempo real.
**Sem dependências externas** (Node.js >= 22.13): `http` + SSE (tempo real) + `node:sqlite`.

## Executar
    npm start
- Jogadores: http://localhost:3000
- Administrador: http://localhost:5050  (usuário `admin`, senha `Adm@2026sen`, definidos em `.env`)

## Celulares na mesma rede Wi-Fi
1. Notebook e celulares na mesma rede. 2. O servidor detecta o IP da LAN e o QR Code já o usa (ex.: `http://192.168.1.100:3000/?code=XXXXX`).
3. Se o IP detectado estiver errado, defina `PUBLIC_URL=http://SEU_IP:3000` no `.env`.
4. Libere as portas 3000 e 5050 no firewall do Windows. O QR Code é gerado no navegador do admin (biblioteca via cdnjs: precisa de internet no admin; sem internet use o código/URL exibidos).

## Hospedar na internet (dois links: jogadores e admin)
**GitHub Pages NÃO serve**: ele só hospeda arquivos estáticos e não executa Node. Use o GitHub apenas para guardar o código e uma hospedagem de Node (Render, Railway, Koyeb...) para rodar o servidor.

Quando a hospedagem define a variável `PORT`, o jogo roda automaticamente em **porta única**:
- Jogadores: `https://SEU-SITE/`
- Administrador: `https://SEU-SITE/admin/` (pede usuário e senha)

Passo a passo (Render, gratuito):
1. Crie um repositório no GitHub e envie a pasta do projeto (o `.gitignore` já deixa `.env` e `data/` de fora).
2. Em render.com: **New > Web Service** > escolha o repositório.
3. Runtime **Node**. Build Command: deixe vazio ou `echo ok` (não há dependências). Start Command: `node server/server.js`.
4. Em **Environment** defina: `NODE_VERSION=22`, `ADMIN_USER=admin`, `ADMIN_PASSWORD=<uma senha forte sua>` e, depois do primeiro deploy, `PUBLIC_URL=https://SEU-SITE.onrender.com`.
5. Teste no celular `https://SEU-SITE.onrender.com/healthz` (deve mostrar "ok"), depois a raiz e `/admin/`.
Observações: o plano gratuito "dorme" após alguns minutos sem uso (abra o site antes da apresentação) e o disco é temporário, então o histórico do SQLite pode ser apagado a cada reinício. HTTPS já vem pronto.

## Como funciona
Admin: Iniciar / Pausar / Retomar / Encerrar / Reiniciar. Depois de iniciar tudo é automático: abertura → roleta (categoria sorteada no servidor) → pergunta (tempo por timestamp do servidor) → resultado + explicação → próxima rodada → fim (salvo no SQLite em `data/`).
Equipe: cada membro vota; qualquer membro confirma a alternativa mais votada (resposta oficial única, trava a equipe). Sem confirmação: vale a mais votada ao fim do tempo; empate = sem resposta. Pontos: acerto 1000 + até 500 de bônus proporcional ao tempo restante na confirmação (automático = sem bônus).
Segurança: senha comparada com scrypt, cookie HttpOnly/SameSite, API admin só na porta 5050 autenticada, rate limit, validação de entradas, o cliente nunca recebe a resposta correta antes do resultado, pontuação calculada uma única vez no servidor.

## Variáveis (.env)
PLAYER_PORT, ADMIN_PORT, ADMIN_USER, ADMIN_PASSWORD, PUBLIC_URL, ROUNDS, QUESTION_SECONDS.

## Testes
    npm test
Para adicionar perguntas edite `server/questions.js` (formato documentado no topo).
