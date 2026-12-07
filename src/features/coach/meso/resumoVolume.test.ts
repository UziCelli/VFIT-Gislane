import { expect, it } from 'vitest'
import { prescreverSessao } from '../../../engine'
import type { Meso } from '../../../engine'
import { resumo } from './resumoVolume'

it('usa cópia efetiva nos movimentos e no maior tempo para gráfico, tabela e limite', () => {
  const l=[10,10,10,10]
  const m:Meso={semanas:3,inicio:'2026-10-01',frequencia:2,dias:[1,4],pausaS:90,metodos:[],divisao:[[{slotId:'a',nome:'A'}],[{slotId:'b',nome:'B'}]],progressao:{principais:[l,l,l],auxiliares:[l,l,l]}}
  const antigo:Meso={...m,progressaoExercicio:{b:[[8,8],[8,8],[8,8]]}}
  const copia=prescreverSessao(antigo,3,2)!
  const atual:Meso={...m,polimentos:{'3-1':{a:{nome:'A',reps:[10,10,10],degraus:0}}}}
  const h={...m,prescricoesRegistradas:{'3-2':{versao:1 as const,sessao:copia,metodos:[]}}}
  const previsto=resumo(atual,h)[2]
  expect(previsto.mov).toBe(46)
  expect(previsto.tempo).toBe(prescreverSessao(atual,3,1)!.tempoMin)
  expect(previsto.tempo).toBeLessThan(16)
})
