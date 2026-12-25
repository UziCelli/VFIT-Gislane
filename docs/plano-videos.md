# Vídeos no treino (#253, PR #254)

Demonstração geral no cartão, envio da execução pelo aluno, orientação falada do coach e marcações no vídeo.

## O que cada um vê
- **Aluno (cartão do exercício):** "Ver demonstração" abaixo do nome (só se houver vídeo **No ar** na aba Vídeos). "Enviar minha execução" (grava pelo app ou galeria, até 60 s; gravado pelo app sem som, da galeria com o som do arquivo) com progresso, Cancelar e Retomar; depois "Vídeo enviado · Aguardando análise". "Orientação do coach" (selo "nova") com "Ligue o som" e, se o coach marcou, o vídeo do aluno com as marcações e os momentos marcados. A orientação mais recente do exercício aparece em todo treino que tiver o mesmo exercício.
- **Coach:** cartão "Execuções para analisar" no Início → `#/execucoes` (fila, mais antigas primeiro) → `#/execucao/:id`: assistir, pausar, caneta, ponto, borracha, desfazer, "Salvar marcações", "Gravar orientação" (até 90 s, com microfone). No presencial, "Enviar orientação" em qualquer cartão, mesmo sem envio do aluno.
- **Reprodução no cartão:** se o vídeo não abrir ou não tocar, o painel continua aberto e diferencia as mensagens. "Tentar de novo" pede um novo link com a autorização normal; não aparece quando falta permissão.

## Onde fica cada coisa
- **Demonstração:** link do YouTube "não listado" em `videos/{exercicioId}` (aba Vídeos, #252). Player `youtube-nocookie`, mudo e em loop, criado só no toque. Uma leitura por abertura do app (`src/features/videos/Demonstracao.tsx`).
- **Registro do vídeo privado:** `midias/{id}` no Firestore (regras em `firestore.rules`; campos em `docs/mapa.md`).
- **Arquivo:** Worker `push/` (mesmo do descanso), Durable Object `Midia`, um por vídeo, em partes de 1 MiB (`push/src/midia.ts`).
- **App:** `src/lib/midias.ts` (regras puras), `src/lib/envioVideo.ts` (envio, retomada, link), `src/features/videos/` (`VideosDoCartao`, `Gravador`, `PlayerPrivado`, `Execucoes`).

## Contrato do Worker (`/midia/*`, só com `VIDEOS = "1"`)
| Rota | Quem | Corpo | Resposta |
|---|---|---|---|
| `POST /midia/iniciar` | autor do `midias/{id}` (lido no Firestore com o token dele; status `enviando`, bytes iguais) | `{ id, bytes, mime }` | `{ faltam: n[] }`; 409 outro arquivo; 507 teto cheio |
| `PUT /midia/parte?id&n` | autor | bytes da parte (1 MiB; a última menor) | `{ ok }` |
| `POST /midia/concluir` | autor | `{ id }` | marca `pronto` no Firestore (token do autor, hora do servidor) e avisa **uma vez** (coach: "Execução para analisar"; aluno: "Orientação do coach") |
| `POST /midia/link` | quem consegue ler `midias/{id}` (aluno dono ou coach da marca) | `{ id }` | `{ url }` assinado (HMAC), vale 10 min |
| `GET /midia/ver?p&id&exp&sig` | link assinado | — | vídeo com `Range` (até 8 MiB por resposta) |
| `POST /midia/apagar` | autor ou coach | `{ id }` | apaga o arquivo |

Avisos sem nome, link ou miniatura. Tipos novos `video` (coach) e `orientacao` (aluno) ligam/desligam em Conta. `tools/limpeza-lgpd.mjs` lê os `midias` do aluno, manda os ids no `/esquecer` (o Worker apaga esses arquivos e os do índice do aluno) e só depois apaga os documentos.

Chave dos links: fica na instância `__chave`, que assina e confere lá dentro (`CryptoKey` não passa pelo RPC do Worker, #543). Teste no motor real: `tests/workerd/` (Miniflare, roda no `npm test`).

Cancelar x concluir: a instância `Midia` decide. Depois de `completo`, o cancelamento do autor responde 409 e o app termina a confirmação; depois do cancelamento, `concluir` responde 404.

## Prazos e publicação pelo Worker (#275, etapa 2): só em emulador
Em produção `VIDEOS = "1"` e o app estão ligados (desde 16–17/12). Este caminho só existe com `TECNICO_EMULADOR = "1"`, definido apenas nos testes (`tests/workerd/`), **nunca** no `wrangler.toml`. Sem ele, o comportamento é o anterior.

**Prazos** (`push/src/prazos.ts`; exclusivos):
| Arquivo | Fica até |
|---|---|
| Envio incompleto | 24 h da abertura |
| Vídeo do aluno sem resposta | 60 dias da publicação |
| Vídeo do aluno respondido antes do corte | 168 h da primeira orientação |
| Orientação | 23:59:59 do último dia do ciclo em São Paulo (sem identidade técnica: 60 dias) |

Registro anterior a esta etapa (sem `prontoEm`) segue o alarme já gravado. Não há `expiraEm`: o prazo sai dos horários do servidor e do ciclo oficial.

**Publicação** (execução e orientação): `/midia/concluir` sela as partes, abre uma transação (falhou: 503, nada enviado), marca a tentativa, grava o `:commit` dentro dela e sobre a versão lida (orientação: identidade técnica, 2º fator, `pronto` e, se for a primeira, `primeiraRespostaId`/`primeiraRespostaEm` juntos; execução: token do autor), relê e confirma. `ok` só com Firestore e arquivo confirmados. Responde `{ ok, vinculada? }`; **422** ciclo sem data válida ou de outro aluno; **409** ciclo encerrado (nos dois, nada é publicado); **503** incerto, pode repetir. Recusa do commit com vínculo (inclusive contenção) só vira publicação sem vínculo se a releitura mostrar o lugar ocupado ou o corte passado.

**Integridade (#555):** decisões de apagar, vencer e publicar usam `documents:batchGet` (`found`/`missing`); só `missing` confirma ausência. Erro, 401/403/404, dado malformado ou divergente = incerto: guarda o arquivo, não serve vencido e tenta de novo (espera até 6 h, **sem teto**). Com tentativa sem desfecho, nem cancelamento (409), nem coach, nem alarme apagam; ela só se encerra com prova (abaixo). Tempo decorrido nunca encerra. `/esquecer` (LGPD) apaga sempre, na hora. Cada envio tem uma geração (cota `projeto:id:geração`): repetir ou cair no meio não soma nem vaza, limpeza atrasada não alcança o envio seguinte e devolução que falha fica anotada no objeto, com alarme. `iniciar` de registro já publicado e sem arquivo: 409.

**Tentativa inconclusiva:** passados 5 min (só "quando conferir"), o Worker pede `rollback` da transação e **depois** lê o registro. Prova: rollback aceito seguido de leitura sem publicação; `pronto` (ou, na de resposta, a primeira resposta já gravada); registro `missing`; ou recusa do servidor ao commit. Sem prova, continua aberta (no máximo 5 por arquivo; depois disso `concluir` responde 503 até a conferência limpar).

**Quarentena:** vencido (ou incompleto selado há 24 h) sem dar para decidir. Arquivo guardado e inacessível (`/ver`, `/midia/link`; repetir `concluir` responde 503), mesmo que o prazo mude, até uma conferência certa; aí toca, ou é apagado. Sem prazo máximo no código (não é promessa de guardar para sempre). A `__cota` conta itens e bytes por projeto à parte do total e guarda uma trilha (entrou/escalou/recuperou/apagou/esquecido, sem uid nem id de vídeo, últimos 200 eventos; só leitura interna). Escala uma vez, quando a espera chega a 6 h. Ninguém é avisado.

**Alternativas e pontos de parada:**
- **A. Transação + rollback** (implementada): provada só no emulador (rollback repetido ou depois do commit = 200; commit pós-rollback = 409; versão velha = 400). Falta provar no Firestore real com token do usuário e com a identidade real, inclusive desfazer pela identidade técnica a transação aberta pelo aluno e o que ele responde para transação expirada. Se recusar, a tentativa fica aberta (seguro, mas retido) até um `concluir` publicar.
- **B. Campo de cerca nas regras:** exige mudar as regras de produção.
- **C. Prazo máximo da quarentena e exceções:** decisão do dono.

Seguem como gates: link de 10 min, modo desligado, autoridade única, identidade, privacidade, interface, aparelho real e custo.

**Ciclo alterado:** o link relê o meso e vale até `min(10 min, prazo)`. O alarme relê antes de apagar; só vale edição gravada (`updateTime`) antes do prazo, então reabrir não ressuscita. Leitura de ciclo mais antiga que a já aplicada é ignorada; o link decide o prazo pela leitura oficial do vídeo e do ciclo (incerta: 503; registro inexistente: 404).

**Privilégio mínimo:** identidade `servico-midia` (claim `servicoMidia`, um token por marca): `get` de um documento de `midias`/`mesos` e as atualizações de publicação (`firestore.rules`, sem mudança). Sem listar, criar, apagar ou ler perfis. A autorização de quem chama continua com o token dele; as decisões acima usam a identidade técnica. No emulador o token é sem assinatura; produção o recusaria. Identidade real (conta de serviço, secret, IAM) depende de decisão do Victor.

**Provado só em emulador** (Miniflare e Firestore emulado, dados fictícios, relógio controlado): prazos, corte, extensão, reabertura, concorrência, repetição, limpeza, reconciliação, isolamento das duas marcas; regras reais em `tests/midia-emulador.test.ts` (no `npm run test:rules`). **Falta:** aparelho real (Safari no iPhone, Chrome no Android), ambiente de ensaio hospedado com App Check, medição de custo e a interface (avisos de prazo, esconder o original vencido).

**Resíduos aceitos até decisão:** ciclo encurtado sem novo pedido de link ainda toca pelo link antigo por até 10 min; o coach ainda publica direto no Firestore sem a checagem do ciclo (sai no PR de ativação); fuso fixo em UTC−3; ciclo estendido e depois editado de novo após o corte não ressuscita (gate "autoridade única"); arquivo sem leitura certa ou com tentativa sem prova fica retido até ela aparecer (só o `/esquecer` apaga antes); o app ainda não explica o 409 "publicação em andamento" ao coach que apaga.

### Rascunho da Política (não publicado)
Não altera `Politica.tsx` nem pede novo aceite.
- "Vídeo da sua execução: fica no app por 7 dias depois da primeira orientação do coach sobre ele. Sem resposta, sai do app 60 dias depois do envio. Envio interrompido: 24 horas."
- "Orientação do coach: fica nos treinos daquele ciclo até o fim do último dia planejado (horário de Brasília). No ciclo seguinte não aparece."
- "Quando o prazo acaba: (1) some do app: o vídeo para de tocar na hora, mesmo com o app aberto; o trecho que o aparelho já tinha carregado pode terminar de passar. (2) Apagado do armazenamento ativo: a limpeza automática apaga o arquivo logo depois; se falhar, tenta de novo, mas o vídeo não volta a tocar. (3) Cópia de recuperação: a Cloudflare mantém uma cópia interna por até 30 dias, que não usamos e que depois some sozinha. O registro do envio, as marcações e o texto continuam no seu histórico."
- Aviso do aluno: "Fica no app por 7 dias depois da resposta do coach (60 dias sem resposta)."
- Aviso do coach: "O aluno poderá assistir até [dia/hora do fim do ciclo]."

Antes de publicar, decidir: orientação em ciclo longo passa dos 60 dias prometidos hoje (limitar ou publicar a Política nova com aceite).

## Privacidade
- Nada privado vai para link público ou "não listado". O link de tocar é assinado, curto (10 min) e só sai depois de o Firestore confirmar que quem pede pode ler o registro.
- Isolamento entre marcas: cada marca tem o próprio Firebase; no Worker o nome da instância leva o projeto e o link assinado também.
- Envio largado no meio é apagado em 24 h. Vídeo pronto fica **60 dias** (`RETENCAO_DIAS`) e depois o arquivo some; o registro, as marcações e o histórico ficam. Execução sem resposta nesse prazo sai da fila do coach e o aluno pode enviar outra.
- Cancelar não apaga envio já confirmado (`pronto`): o Worker responde 409 e o arquivo fica.
- "Dar acesso ao app" do presencial leva os `midias` para a conta nova (regra: só `alunoId`, só para o `migradoPara`).

## Custo (zero, sem cartão)
- Firebase Storage exige plano pago (o projeto é Spark): descartado. R2 tem cota grátis, mas a ativação pede forma de pagamento: descartado.
- **Durable Objects SQLite no plano Workers Free:** 5 GB no total da conta, 100 mil linhas gravadas/dia, 100 mil pedidos/dia. Passou do limite = **erro, sem cobrança** ([preços](https://developers.cloudflare.com/durable-objects/platform/pricing/), [limites](https://developers.cloudflare.com/durable-objects/platform/limits/)). Teto próprio de 4 GB (`TETO_TOTAL`): acima dele o envio responde "Espaço de vídeos cheio".
- **Estimativa:** gravado pelo app, ~7 MB por minuto (900 kbit/s). 30 alunos × 4 envios/mês (~5 MB) + 120 orientações (~8 MB) ≈ 1,6 GB/mês; com 60 dias de retenção, ~3,2 GB guardados. Cada envio de 7 MB ≈ 10 pedidos e ~20 linhas gravadas; cada vez que toca ≈ 2 pedidos. Tráfego de saída do Worker não é cobrado.
- **Para não passar do grátis:** o Worker fica no plano Free (sem cartão, não há como cobrar). Se a conta Cloudflare um dia virar paga, revisar antes `TETO_TOTAL` e `RETENCAO_DIAS`.

## Ligar (só com autorização do Victor)

**Ligado em 16/12/2026** com a autorização do Victor (#275): passos 0 a 2 feitos (Política 2026-12-16, novo aceite). A guarda de 7 dias da #275 vem depois.

0. Atualizar a Política de Privacidade (vídeo do aluno guardado na Cloudflare por 60 dias) e decidir se pede novo aceite (`VERSAO_PRIVACIDADE`).
1. `push/wrangler.toml`: `VIDEOS = "1"` (publica pelo `push.yml`).
2. `.env.production` das marcas: `VITE_VIDEOS_PRIVADOS=1`.
Desligado, as rotas respondem 404 e nada aparece no app (a demonstração do YouTube funciona sempre).
