# Karaokê

Karaokê de festa. O PC toca na TV, e os celulares escolhem a música, escutam a voz e votam.

## Usar na festa

1. Abre o `Karaoke-Instalador.exe` (só na primeira vez). O Windows pode avisar que o app não é assinado: **Mais informações > Executar assim mesmo**.
   Salva na pasta Downloads e abre de lá: direto do WhatsApp ou de dentro do `.zip` ele falha com "Error launching installer".
2. Liga o PC na TV por HDMI e abre o **Karaokê** na área de trabalho.
3. Liga o microfone direto na caixa de som.
4. A galera lê o QR Code e entra.

O PC e os celulares precisam de internet. Não precisam estar na mesma rede.

**Antes da primeira festa:** em *Configurar*, cola uma chave grátis da YouTube Data API v3 para liberar a busca por nome. Sem ela, dá para colar o link do vídeo.

F11 alterna a tela cheia. *Sair* fecha o app; a fila e o ranking ficam salvos. O QR Code muda a cada vez que o app abre.

O app se atualiza sozinho: a TV mostra o download e, quando termina, **Atualizar agora** fecha, instala e abre de novo. Sem tocar no botão, a versão nova é instalada ao fechar.

## Regras

| | |
|---|---|
| Fila | Rodízio: quem cantou menos passa na frente. Até 5 músicas pedidas por pessoa. |
| Vez | 60 s para tocar em Cantar. Quem não aparece perde a vez uma vez; na segunda, sai da fila. |
| Nota | 70% app + 30% votos (até 30 s para votar; quem cantou não vota). |
| Duelo | A mesma música, um depois do outro. A galera vota em quem venceu; os 30% são divididos pelos votos. Quem não aparece perde por W.O. |
| Dueto | Os dois juntos, cada um com seu celular. A nota do app é a média, e o resultado vale para a dupla. |
| Ranking | Vale a melhor nota de cada um. *Encerrar a festa* mostra o pódio, e dá para continuar depois. |

A nota do app é uma estimativa. O YouTube não informa a melodia, então ela mede quanto a pessoa cantou, a afinação e a firmeza da voz.

## Como funciona

```
Executável (Electron)
├── Servidor Next.js em 127.0.0.1    fila, votos e ranking (lib/party.ts)
├── cloudflared                       link HTTPS temporário para os celulares
└── Janela em tela cheia              TV: QR Code, vídeo, nota
Celular (navegador)                   busca, vota e analisa a voz; só envia números
```

## Desenvolver

```bash
npm install
npm run dev        # TV em localhost:3000, celular em localhost:3000/celular
npm test
npm run app        # abre no Electron, com túnel (Windows e Linux)
npm run exe        # gera dist/Karaoke-Instalador.exe
```

Para lançar uma versão, suba o `version` do `package.json`: o GitHub Actions testa no Windows e publica a release.
