# Da ficha do aluno à máquina utilizada

[Índice](README.md) · [Catálogo](../plano-catalogo-exercicios.md) · [Planos e agenda](../plano-demo-planos-agenda.md) · [Aceite](aceite.md)

<a id="cadastro"></a>
## Cadastro · #530

**Alunos → Academias** reúne cadastro, edição, vínculos, acervo e arquivamento. Oferecer “Nova academia” na ficha e em Máquinas. Salvar retorna ao formulário preenchido com a nova unidade selecionada. Cancelar conserva o rascunho.

**Publicado ([#560](https://github.com/UziCelli/VFIT-Gislane/pull/560)):** filial, vários vínculos, principal opcional, filtro e arquivamento. A principal segue valendo para máquinas e conector; aplicar máquinas é ação separada que protege passado e sessões iniciadas. **Pendente:** impactos completos ao arquivar/trocar a principal, duplicatas e acervo, vincular aluno pela tela da academia, uso real offline. O parágrafo abaixo é o contrato completo.

Distinguir filiais, sugerir possíveis duplicatas e revisar locais antigos em texto livre. Um vínculo antigo continua válido como principal. Permitir várias academias e treino sem unidade. Ao trocar a principal ou arquivar, listar impactos futuros. Separar “Salvar vínculo” de “Aplicar aos treinos”. Se faltar o acervo, bloquear a reaplicação e preservar as associações.

<a id="localizacao"></a>
## Localização opcional · #531

Buscar no Mapas, usar a posição atual, marcar um pino livre ou pular. Confirmar, ajustar e remover o ponto da academia independentemente de ficha pública. Condomínio pode usar apelido e pino privado.

Ao identificar o local no início do treino, explicar a finalidade. Oferecer precisão adicional se a margem de erro impedir a decisão. Limitar a consulta à ação em primeiro plano e às unidades autorizadas. Descartar a posição da pessoa após comparar. Evitar exposição de endereços residenciais e trajetórias.

A escolha explícita da sessão prevalece. Se a sugestão divergir da agenda, houver ambiguidade ou andares sobrepostos, pedir confirmação. Na falta de sinal ou permissão, oferecer a aula prevista, a principal e seleção manual. A posição do coach remoto não identifica o treino do aluno.

<a id="atendimento"></a>
## Atendimento · #532

Local previsto pertence ao horário recorrente, com substituição por ocorrência, remarcação ou reposição. A sessão registra o local efetivo. Distinguir “Só esta aula” de “Próximas aulas”. Mostrar e filtrar a unidade na agenda sem mudar cobrança, créditos ou frequência.

Mensal usa padrão recorrente. Pacote permite escolher por atendimento. Online admite treino sem aula. Híbrido separa atendimento e sessão autônoma.

### Contrato de ocorrência — Proposto (#497, #498, #500, #546)

- A **ocorrência** (marca, coach, aluno, origem em São Paulo) tem identidade própria, independente do treino escolhido e do horário atual. Direito contratado, compromisso e execução são coisas distintas.
- Reposição consome o mesmo direito: pacote de 8 = 7 originais + 1 reposição, nunca 9. Remarcar move a mesma ocorrência. Dupla = uma ocorrência por aluno.
- Presença é confirmada de forma explícita, uma vez; não vem do relógio nem de abrir um treino (#546).
- Recomeçar programação preserva passado, pagamentos e execução. Calendário Apple começa como **exportação**, não sincronização (#541).

```mermaid
flowchart LR
  A[Ocorrência marcada] --> B[Aula confirmada]
  A --> C[Falta ou desmarcada]
  A --> D[Remarcar mesma ocorrência]
  C --> E[Crédito elegível] --> F[Destino reservado] --> B
  D --> B
  B --> G[Histórico e resumo]
```

**Pendente:** [#544](https://github.com/UziCelli/VFIT-Gislane/pull/544) segue rascunho. Gate: demonstrar uma reposição por origem em todas as versões e registros, com transição planejada e sem apagar créditos.

<a id="maquina"></a>
## Máquina · #533

Filtrar o acervo da unidade pelo exercício base ou próprio e requisitos mecânicos. Uma polia admite crossover compatível. Duas requerem duas saídas utilizáveis.

Respeitar escolha compatível. Com uma opção, associar. Com várias, destacar a habitual e pedir confirmação por rótulo reconhecível. Sem opção, permitir registrar sem inventar escala e encaminhar a pendência. GPS identifica o local, nunca o equipamento.

**Proposto — resolução:** exercício/variante → requisitos → academia confirmada na sessão → máquinas compatíveis → escolha ou preferência clara → **cópia por série** (máquina, escala e versão). Nome ou aparência não provam equivalência. Máquina ou escala nova abre nova referência, salvo equivalência validada. Hoje o app grava e usa a máquina por slot/sessão; a cópia por série tem só a base abaixo, **sem escritor** (**Pendente**).

Na troca pontual, preservar as séries feitas e resolver novamente [escala](carga.md) e [referência](rm.md) das próximas. Tornar padrão exige ação separada.

**Base pronta — campo por série** (só leitura; nenhuma tela grava e as regras **recusam** a escrita):

- `registros/{id}.maquinas.<slotId>.sN` = texto JSON `{"carga": <o mesmo número gravado em cargas.<slotId>.sN>, "maquina": <MaquinaTreino ou null>}`; `null` = sem máquina, sabido. Texto, e não mapa, para o `merge` não misturar escalas kg/nível. `prescricaoRegistrada` segue `versao: 1`.
- Leitura: `maquinaDaSerie` (`src/lib/maquinas.ts`) recebe o registro do treino. Exercício sem nenhum valor (ou série sem carga): como hoje (`maquinaUsada`: máquina ou `'legado'`). Valor válido com carga igual vale. Valor ilegível, carga diferente ou série com carga sem valor num exercício que tem valor em outra: `'desconhecida'`.
- `'desconhecida'` nunca vira kg, volume, 1RM, recorde, referência, sugestão, dica ou máquina atual; a série segue feita e o número anotado segue visível.
- Leitores (`src/lib/maquinaSerie.ts`): cada série tem `unidade` `'kg' | 'nivel' | 'desconhecida'`; só `'kg'` entra em conta de kg. Volume (desconhecida = série sem equivalência, total "parcial"), carga máxima, recorde, 1RM, carga anterior, sugestão, fatores, Evolução, semana do coach, base de drop/calculadora, progressão com polimento e Físio separam por série. Quem só recebe `Cargas` usa `soKg`/`docsParaRegistrosKg`.
- Também por série: filtro de volume por aparelho (série não confirmada deixa a semana parcial), ranking do coach (volume incompleto vira "Volume indisponível", sem posição e no fim; XP soma só o kg conhecido), texto do conector (unidade e máquina por série), quadro Por exercício (um ponto por aparelho), segmentos do corpo, sinais do coach e relatório (nível por série não é kg).
- Pendente antes de ligar a escrita:
  - Ranking dos alunos (`lib/rankingPublico.ts`): publica e ordena só o kg conhecido, sem marca. Decisão do dono: kg incompleto nunca aparece como completo; falta campo novo (mexe nas regras do Firestore).
  - Quadro Por exercício: com duas máquinas no mesmo treino, o volume do exercício inteiro aparece no ponto da última.
- Em 2 lados a carga amarrada é o total de `cargas` (o lado em `lados` não entra).
- Risco que sobra: app antigo refazer a série com a **mesma** carga em outra máquina.
- Ao ligar a escrita (outra entrega): gravar o valor junto de **toda** carga, liberar o campo nas regras (criação, atualização e cancelamento) e publicar as regras nas duas marcas antes do app.
