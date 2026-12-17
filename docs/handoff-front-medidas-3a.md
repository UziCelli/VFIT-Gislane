# Handoff front-end: alerta de erro e 3ª medida

Back-end pronto (funções puras em `src/lib/etm.ts`, campos novos em `avaliacoes`). A tela é com o front-end.

## O que mudou no dado
`avaliacoes/{id}` ganhou 4 mapas opcionais, com as mesmas chaves de `perimetros`/`dobras`:
`dobras3`, `dobras4`, `perimetros3`, `perimetros4` (além de `dobras2`/`perimetros2` que já existiam).
Máximo de 4 medidas por ponto (`MAX_MEDIDAS`). `lerAvaliacao` e `paraDoc` já leem e gravam. Regras do Firestore atualizadas.

## Regra de qual valor vale
- 1 medida: ela mesma.
- 2 ou mais: **média das 2 medidas mais próximas** (empate: o par mais cedo). Isso já está em `efetiva()`, então IMC, % de gordura e evolução usam o valor certo sem mexer.
- ETM do aluno continua usando só os pares 1ª×2ª (não enviesa).

## Função para o alerta (usar a cada digitação, na hora)
```ts
import { avaliarPonto, valoresDoPonto, pontosDoTipo, MAX_MEDIDAS } from '../../lib/etm'

avaliarPonto([10, 12], 'dobra')       // 'dobra' | 'perimetro'
// → { n, pct, dentro, pede, valor, usadas }
```
- `null` se há menos de 2 medidas (sem alerta).
- `dentro: true`: ponto resolvido (par mais próximo dentro de 5% dobra / 1% perímetro). Sem alerta.
- `pede: true`: erro alto e ainda cabe outra medida. **Mostrar o alerta junto do campo e abrir o campo da medida n+1.**
- `dentro: false` e `pede: false`: chegou na 4ª e nenhum par fechou. Avisar "sem par confiável; vale o mais próximo" e não abrir mais campo.
- `valor`: o que vai valer; `usadas`: posições (0 = 1ª) das duas medidas que valem (dá para destacar as duas).
- `pontosDoTipo(avaliacao, 'dobras' | 'perimetros')` devolve a lista de todos os pontos avaliados (para o resumo).

## Comportamento esperado da tela
1. Alerta aparece **ao lado do ponto medido**, não no fim da página.
2. Com `pede`, surge o campo da próxima medida logo abaixo (sem pop-up), repetindo até `dentro` ou 4ª medida.
3. Sempre opcional: o coach pode ignorar o alerta e salvar (avaliação rápida). Nada bloqueia o salvar.
4. Botão redondo "OK" por medida para travar o campo e evitar edição sem querer (só estado de tela; **não há campo no banco**). Reabrir para editar deve ser possível.
5. Gravar: só enviar `dobras3/4`, `perimetros3/4` com os pontos preenchidos (`paraDoc` já ignora mapas vazios).
6. O fim da página (bloco "Erro técnico de medição") pode continuar como resumo; `foraDaTolerancia` antigo ainda existe (só 1ª×2ª), mas prefira `avaliarPonto`.
