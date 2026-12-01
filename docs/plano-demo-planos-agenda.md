# Plano: demo grátis, leads, planos e agenda dos presenciais (01/12/2026)

Pedido do Victor (ideia da Gislane). Vale para as duas marcas; cada coach liga a própria promo.
Decisões do dono: PAR-Q com algum "sim" bloqueia o acesso até a pessoa mandar a liberação médica e o coach confirmar.
Pagamento automático: espera o dono avaliar um repositório grátis; até lá, o pagamento continua pelo Pix que já existe.

## Fases (uma PR por fase, em rascunho, revisão do Codex)

| Fase | O que entrega | Depende de |
|---|---|---|
| 1a | Gerador do treino demo (puro, `src/engine/demo.ts`) + modelos de base + testes | nada |
| 1b | Promo sazonal (coach liga/desliga), cadastro demo de 30 dias sem aprovação, anamnese + PAR-Q antes do treino, lista de Leads no coach, "Virar aluno" | 1a; PRs 288 e 292 juntadas (mexem em `firestore.rules` e `acesso.ts`) |
| 2 | Planos: coach cria (nome, valor, aulas por semana, remarcações por semana) e atribui ao aluno; cobrança pelo Pix atual | 1b |
| 3 | Agenda presencial: horários fixos do aluno, horários livres do coach, remarcação com 24 h de antecedência dentro do limite do plano, aviso push ao coach e ao aluno | 2 |
| 4 | Novidades do app (nova leva em `Novidades.tsx`) explicando demo, planos e agenda | 3 |
| Depois | Pagamento dentro do app (gateway) | escolha do dono |

## Fase 1a: gerador do treino demo

- Entrada: frequência (2 a 5 treinos por semana), nível (`iniciante` | `intermediario` | `avancado`), tempo por treino (30 a 90 min), início (YYYY-MM-DD), dias da semana opcionais e articulações com dor (ids da anamnese).
- Saída: um `Meso` comum de 4 semanas (cobre os 30 dias), com `tempoLimiteMin` = tempo informado.
- Divisão por frequência: 2 = corpo todo A/B; 3 = corpo todo A/B/C; 4 = superior/inferior x2; 5 = A/B/C/D/E.
- Volume por nível (séries e reps em `progressao`), progressão leve semana a semana, sem métodos avançados.
- Tempo: tira auxiliares do fim até a sessão caber no tempo (`prescreverSessao().tempoMin`), nunca abaixo de 4 exercícios.
- Dor: troca o exercício que carrega a articulação com dor por uma alternativa que não carregue (`articulacoesDo`); sem alternativa, o exercício sai. Nada que carregue a dor volta, mesmo que o treino fique com menos de 4.
- Só exercícios do catálogo; teste garante que todos resolvem.

## Fase 1b: promo, cadastro demo e leads (desenho)

- `config/demo` (por projeto/marca): `{ aberta: bool, ate?: Timestamp }`. Só o coach grava; qualquer pessoa logada lê.
- Cadastro com a promo aberta: `status: 'demo'`, `demoAte = agora + 30 dias` (regra confere `request.time + 30d`). Sem promo: fluxo atual (`aguardando`).
- `liberado()` (regras e `acesso.ts`) passa a aceitar `status == 'demo' && request.time < demoAte`, sem carência.
- Antes do treino: anamnese com PAR-Q obrigatória. Algum "sim" no PAR-Q (`avisoMedico`) = sem treino; tela pede a liberação médica pelo WhatsApp do coach; o coach confirma em "Liberação médica conferida" (já existe `liberadoEm`).
- Sem "sim": o app gera o treino (1a) e grava um meso com `origem: 'demo'` do próprio aluno (regra limita: 1 por lead, só com status demo, tamanho máximo).
- Coach: aba Leads (nome, dias restantes, PAR-Q pendente, treinou ou não) e "Virar aluno" (status `ativo`, `pagoAte`, plano).
- Fim dos 30 dias: acesso pausa sozinho (tela com convite para virar aluno e o WhatsApp do coach). Leads vencidos entram na limpeza LGPD como os demais.

## Fases 2 e 3 (desenho resumido)

- `planos/{id}`: `{ coachId, nome, valor, aulasSemana, remarcacoesSemana, ativo }`. Aluno ganha `planoId`. Presencial com app usa `modalidade: 'presencial'` (o campo `presencial` atual continua sendo o aluno sem login).
- `agenda/{alunoId}`: horários fixos (dia da semana + hora). `horarios/{coachId}`: grade de horários livres.
- `remarcacoes/{id}`: `{ alunoId, de, para, criadaEm }`. Regra: `para` e `de` pelo menos 24 h à frente, horário livre, no máximo `remarcacoesSemana` por semana. Push ao coach ("Fulano remarcou para ter 18h") e confirmação ao aluno.
