# Ordem, contratos e próximos passos

[Índice](README.md) · [Aceite](aceite.md) · Planejamento até 31/12: **desenhar e organizar**, não publicar o épico.

## Contratos A–F — Proposto (Opus)

Os nomes `astra/*` são **propostas**; esses módulos não existem.

| | Recorte | Contrato | Depende de | Pode desenhar já? |
| --- | --- | --- | --- | --- |
| **A** | Base (`astra/contratos`) | Tipos, versões, estados; contexto por série; passado protegido; corte por execução e recebimento | #528, #533 | Sim |
| **B** | Referência (`astra/referencia`) | Consolidada, provisória e recorde independentes, derivadas do que já existe | A | Sim |
| **C** | Guardas e tendência (`astra/guardas`) | Restrição, recuperação, retorno → segue, mantém, revisa ou abstém | A, B e parâmetros | Não: faltam parâmetros |
| **D** | Alternativas (`astra/busca`) | Ordem de hipertrofia com degraus de [`aparelho.ts`](../../src/engine/aparelho.ts) | B, C e parâmetros | Não |
| **E** | Servidor | `/sugestao` e `/decisao`, autorização, versão, revalidação, repetição sem duplicar | A–D, escolha do backend | Só a fronteira |
| **F** | Aquecimento | Campos opcionais, tempos separados, `volumeDaExecucao` de [`evolucao.ts`](../../src/lib/evolucao.ts) | A | Sim |

```mermaid
flowchart LR
  A --> B --> C --> D --> E
  A --> F
  P[Parâmetros aprovados] --> C
  P --> D
```

**Simplicidade:** sem banco novo, coleção de referências, segunda fórmula de volume, fila offline paralela ou tela de matriz sem necessidade provada. Campos só somados; nada histórico é regravado.

## Antes de qualquer PR de código

- Inventário de campos existentes e lacunas nas duas marcas.
- Os quatro caminhos que escrevem prescrição respeitam o passado: editor, Alertas, conector e edição presencial.
- Compatibilidade com dados antigos, app em cache e as rules.
- Se houver servidor: provar que regras privadas não aparecem nos bundles, sourcemaps nem precache; medir latência e cota com dados sintéticos.
- Chave desligada mantém o comportamento atual.
- Astra revisa o desenho; Celli recebe o resumo do recorte antes do código.
- Nota no histórico do app na própria PR que mudar a tela.

## Janelas até 31/12 (flexíveis)

| Janela | Entrega de desenho | Saída |
| --- | --- | --- |
| 23–24/12 | #528, #529, #533 | Evidência e lacunas, fluxos, interfaces, testes sintéticos |
| 26–27/12 | #530–#532 e agenda (#498, #500, #502, #541, #546) | Créditos, reposição, confirmação de aula, exportação, GPS/manual |
| 28–29/12 | #524, #534, #535 | Volume previsto, evolução, calculadora do coach, fila |
| 30–31/12 | Revisão geral | Backlog priorizado, contratos versionados, aceite, rollout; marketing à parte |

O que não couber fica registrado para janeiro.

## Dúvidas em aberto

1. As duas estratégias podem coexistir na mesma ocorrência? Qual vence?
2. Parâmetros das [lacunas](evidencia.md#lacunas).
3. Quem define a faixa de repetições usada para testar "mais reps"?
4. Worker dedicado ou reaproveitado, com qual custo e latência?
5. Aquecimento: base do percentual, se algum dia houver sugestão.
6. Reposição: como fazer a transição do app antigo antes de travar (#544)?
7. Falta, cancelamento e aula extra: mantêm as regras vigentes até decisão.
