// #528: volume desconhecido nunca vira zero, estimativa marcada e variação só entre coberturas comparáveis.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Timestamp } from 'firebase/firestore'
import { metodosDaSessao, prescreverSessao, type AplicacaoMetodo, type MaquinaTreino, type Meso } from '../../../engine'
import { notaVolume, textoVolume, type RegistroEvolucao } from '../../../lib/evolucao'
import { relatorioCiclo } from '../../../lib/relatorio'
import { dadosCartaoRelatorio, textosRelatorio } from '../../relatorio/cartaoRelatorio'
import AnaliseVolume from './AnaliseVolume'
import GraficoVolumeHistorico from './GraficoVolumeHistorico'
import { periodosPersonalizados, periodosVolume } from './filtrosVolume'
import { blocosHistorico, prepararHistoricoVolume } from './resumoVolume'

const A: MaquinaTreino = { ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'W4', tipo: 'maquina', unidade: 'nivel', niveis: 8, kgNivel: [10, 15, 20, 25, 30, 35, 40, 45] }
const SEM_KG: MaquinaTreino = { ref: A.ref, nome: 'W4', tipo: 'maquina', unidade: 'nivel', niveis: 8 }
const reps = [[10, 10], [10, 10], [10, 10]]
const meso = (maquina?: MaquinaTreino, frequencia = 1): Meso => ({
  inicio: '2026-11-02', frequencia, semanas: 3, pausaS: 60, metodos: [],
  progressao: { principais: reps, auxiliares: reps },
  divisao: Array.from({ length: frequencia }, () => [{ slotId: 'a', nome: 'Supino Reto Máquina', ...(maquina && { maquina }) }]),
})
const quando = (w: number) => Timestamp.fromMillis(Date.parse('2026-11-02T12:00-03:00') + (w - 1) * 7 * 86_400_000)
function reg(w: number, cargas: number[], maquina?: MaquinaTreino, extra: Partial<RegistroEvolucao> = {}, m = meso(maquina)): RegistroEvolucao {
  const treino = extra.treino ?? 1
  return {
    mesoId: 'm', semana: w, treino, realizado: true, realizadoEm: quando(w), cargas: { a: Object.fromEntries(cargas.map((c, i) => [`s${i + 1}`, c])) },
    prescricaoRegistrada: JSON.stringify({ versao: 1, sessao: prescreverSessao(m, w, treino), metodos: metodosDaSessao(m, w, treino) }), ...extra,
  }
}
const historico = (regs: RegistroEvolucao[], m = meso()) => prepararHistoricoVolume([{ id: 'm', meso: m }], regs)
const comparar = (regs: RegistroEvolucao[], m = meso()) => {
  const blocos = blocosHistorico(historico(regs, m))
  return periodosVolume(blocos, 1, 2)
}

describe('zero desconhecido, zero real e estimativa', () => {
  const fmt = (n: number) => `${n} kg`
  it('escreve — só quando há série de fora e nada somado', () => {
    expect(textoVolume({ volumeKg: 0, semEquivalencia: 2 }, fmt)).toBe('—')
    expect(textoVolume({ volumeKg: 0 }, fmt)).toBe('0 kg')
    expect(textoVolume({ volumeKg: 0, volumeEstimadoKg: 840 }, fmt)).toBe('≈ 840 kg')
    expect(textoVolume({ volumeKg: 200, volumeEstimadoKg: 840, semEquivalencia: 1 }, fmt)).toBe('≈ 1040 kg (parcial)')
  })
  it('separa o medido do estimado na frase', () => {
    expect(notaVolume(840, 0, 200)).toBe('200 kg medidos + ≈ 840 kg estimados de níveis')
    expect(notaVolume(0, 1, 200)).toBe('1 série sem equivalência ficou de fora')
  })
  it('cartão do relatório não mostra 0 kg quando nada converte', () => {
    const rel = relatorioCiclo([{ id: 'm', meso: meso() }], [reg(1, [4, 5], SEM_KG)], 'm', new Date('2026-12-01T12:00-03:00'))!
    const volume = textosRelatorio(dadosCartaoRelatorio(rel, 'Aluna')).numeros[1]
    expect(volume).toEqual({ valor: '—', rotulo: 'volume sem equivalência em kg' })
  })
  it('cartão do relatório marca estimativa e separa o medido', () => {
    const rel = relatorioCiclo([{ id: 'm', meso: meso() }], [reg(1, [4, 5], A)], 'm', new Date('2026-12-01T12:00-03:00'))!
    const volume = textosRelatorio(dadosCartaoRelatorio(rel, 'Aluna')).numeros[1]
    expect(volume).toEqual({ valor: '≈ 550 kg', rotulo: '0 kg medidos + ≈ 550 kg estimados' })
  })
  it('gráfico e totais da análise não mostram zero para carga desconhecida', () => {
    const regs = [reg(1, [4, 5], SEM_KG)]
    const html = renderToStaticMarkup(<AnaliseVolume uid="u" historico={historico(regs)} registros={regs} ajustar={() => {}} />)
    expect(html).toContain('sem equivalência')
    expect(html).not.toMatch(/>0 kg</)
  })
})

describe('cobertura de semana e de intervalo', () => {
  it('compara semanas completas', () => {
    expect(comparar([reg(1, [20, 20]), reg(2, [25, 25])]).pct).toBeCloseTo(25)
  })
  it('semana com treino faltando ou série sem carga é parcial: sem variação', () => {
    const dois = meso(undefined, 2)
    const t = (w: number, treino: number, c: number[]) => reg(w, c, undefined, { treino }, dois)
    const faltando = comparar([t(1, 1, [20, 20]), t(1, 2, [20, 20]), t(2, 1, [20, 20])], dois)
    expect(faltando.pct).toBeNull()
    expect(faltando.atual.parcial).toBe(true)
    expect(faltando.anterior.parcial).toBe(false)
    expect(comparar([reg(1, [20, 20]), reg(2, [20])]).pct).toBeNull()
    expect(comparar([reg(1, [20, 20]), reg(2, [20, 20], undefined, { realizado: false })]).pct).toBeNull()
  })
  const intervalo = (regs: RegistroEvolucao[], fim = '2026-11-15', hoje = '2026-12-22') =>
    periodosPersonalizados(historico(regs).planos, regs, undefined, undefined, '2026-11-09', fim, Date.parse(`${hoje}T00:00Z`) / 86_400_000)!
  it('intervalos com o mesmo número de treinos completos comparam', () => {
    expect(intervalo([reg(1, [20, 20]), reg(2, [25, 25])]).pct).toBeCloseTo(25)
  })
  it('número de treinos diferente, registro parcial ou período em andamento: sem variação', () => {
    const extra = reg(2, [25, 25], undefined, { semana: 3, realizadoEm: quando(2) }, meso())
    expect(intervalo([reg(1, [20, 20]), reg(2, [25, 25]), { ...extra, prescricaoRegistrada: undefined }]).pct).toBeNull()
    expect(intervalo([reg(1, [20, 20]), reg(2, [25])]).pct).toBeNull()
    const andamento = intervalo([reg(1, [20, 20]), reg(2, [25, 25])], '2026-11-15', '2026-11-12')
    expect(andamento.pct).toBeNull()
    expect(andamento.atual.parcial).toBe(true)
  })
})

// Caminho da linha principal do gráfico de kg: "L" = dois pontos ligados (tendência).
const linha = (regs: RegistroEvolucao[], m = meso()) =>
  renderToStaticMarkup(<GraficoVolumeHistorico blocos={blocosHistorico(historico(regs, m))} carga />)
    .match(/<path d="([^"]*)" fill="none" stroke="var\(--color-marca-400\)"/)![1]

describe('gate de comparação', () => {
  const janelas = (regs: RegistroEvolucao[], m = meso()) =>
    periodosPersonalizados(historico(regs, m).planos, regs, undefined, undefined, '2026-11-09', '2026-11-15', Date.parse('2026-12-22T00:00Z') / 86_400_000)!

  it('duas janelas encerradas sem treino concluído não têm variação, classificação nem linha', () => {
    const regs = [reg(1, [20, 20], undefined, { realizado: false }), reg(2, [25, 25], undefined, { realizado: false })]
    expect(janelas(regs).pct).toBeNull()
    expect(janelas(regs).atual.total).toBeGreaterThan(0) // o volume continua visível
    expect(comparar(regs).pct).toBeNull()
    expect(linha(regs)).not.toContain('L')
  })
  it('mesma quantidade de lacunas em séries diferentes não prova a mesma cobertura', () => {
    const s2 = reg(2, [], undefined, { cargas: { a: { s2: 25 } } })
    const regs = [reg(1, [20]), s2]
    for (const r of [janelas(regs), comparar(regs)]) {
      expect(r.pct).toBeNull()
      expect(r.atual.parcial).toBe(true)
      expect(r.atual.total).toBe(250)
    }
    expect(linha(regs)).not.toContain('L')
  })
  it('treino previsto que ficou pendente no intervalo tira a variação', () => {
    const dois = meso(undefined, 2)
    const t = (w: number, treino: number) => reg(w, [20, 20], undefined, { treino }, dois)
    const regs = [t(1, 1), t(2, 1)] // o treino 2 nunca foi feito, nas duas semanas
    expect(janelas(regs, dois).pct).toBeNull()
    expect(janelas(regs, dois).atual.parcial).toBe(true)
    expect(linha(regs, dois)).not.toContain('L')
  })
  it('controle: períodos completos comparam e a linha liga', () => {
    const regs = [reg(1, [20, 20]), reg(2, [25, 25])]
    expect(janelas(regs).pct).toBeCloseTo(25)
    expect(comparar(regs).pct).toBeCloseTo(25)
    expect(linha(regs)).toContain('L')
  })
})

// Codex P2 na #550: a cobertura vale para toda etapa prescrita com carga, não só as séries-base.
describe('etapas dos métodos na cobertura', () => {
  const com = (...metodos: Partial<AplicacaoMetodo>[]): Meso => ({
    ...meso(), metodos: [1, 2, 3].flatMap((semana) => metodos.map((m) => ({ ativo: true, semana, treino: 1, exercicio: 1, escopo: 'Série específica', serie: 2, ...m }) as AplicacaoMetodo)),
  })
  // Sem isto os casos abaixo passariam sem método nenhum.
  const prescrito = (m: Meso) => prescreverSessao(m, 1, 1)!.exercicios[0]
  const janelas = (regs: RegistroEvolucao[], m: Meso) =>
    periodosPersonalizados(historico(regs, m).planos, regs, undefined, undefined, '2026-11-09', '2026-11-15', Date.parse('2026-12-22T00:00Z') / 86_400_000)!
  const resultado = (a: number[], b: number[], m: Meso) => {
    const regs = [reg(1, a, undefined, {}, m), reg(2, b, undefined, {}, m)]
    return { semanal: comparar(regs, m), datas: janelas(regs, m), liga: linha(regs, m).includes('L') }
  }

  it('drop sem carga mantém o volume, mas não vira queda', () => {
    expect(prescrito(com({ metodo: 'Dropset', etapas: 1 })).reps).toEqual([10, 10, 10])
    const r = resultado([20, 20, 10], [20, 20], com({ metodo: 'Dropset', etapas: 1 }))
    for (const x of [r.semanal, r.datas]) {
      expect([x.anterior.total, x.atual.total]).toEqual([500, 400])
      expect(x.atual.parcial).toBe(true)
      expect(x.pct).toBeNull()
    }
    expect(r.liga).toBe(false)
  })
  it('controle: drop completo nas duas semanas compara', () => {
    const r = resultado([20, 20, 10], [25, 25, 12.5], com({ metodo: 'Dropset', etapas: 1 }))
    expect(r.semanal.pct).toBeCloseTo(25)
    expect(r.datas.pct).toBeCloseTo(25)
    expect(r.liga).toBe(true)
  })
  it('cluster e método de grupo não criam etapa que não existe', () => {
    for (const m of [com({ metodo: 'Clusterset', blocos: 3, repsPorBloco: 4 }), com({ metodo: 'Circuito' })]) {
      expect(prescrito(m).rotulo).not.toBe('')
      expect(prescrito(m).reps).toHaveLength(2)
      const r = resultado([20, 20], [25, 25], m)
      expect(r.semanal.pct).toBeCloseTo(25)
      expect(r.liga).toBe(true)
    }
  })
  it('mini do rest-pause nunca anotada não é lacuna', () => {
    const r = resultado([20, 20], [25, 25], com({ metodo: 'Rest-pause', blocos: 3 }))
    expect(r.semanal.pct).toBeCloseTo(25)
    expect(r.datas.pct).toBeCloseTo(25)
  })
  it('mini anotada em uma semana e faltando na outra é lacuna; completa nas duas compara', () => {
    const m = com({ metodo: 'Rest-pause', blocos: 2, repsPorBloco: 3 }) // 2 séries + 1 mini (coluna s3)
    const mini = (w: number, kg: number) => reg(w, [kg, kg, kg], undefined, { reps: { a: { s3: 3 } } }, m)
    const falta = [mini(1, 20), reg(2, [20, 20], undefined, {}, m)]
    expect(comparar(falta, m).pct).toBeNull()
    expect(janelas(falta, m).pct).toBeNull()
    expect(comparar([mini(1, 20), mini(2, 25)], m).pct).toBeCloseTo(25)
  })
})

// Codex P2 na #550: janela por datas ainda aberta não liga pontos no gráfico (o resumo já não comparava).
describe('gráfico do intervalo em andamento', () => {
  const regs = [reg(1, [20, 20]), reg(2, [25, 25])] // 02/11 e 09/11, completos
  const recorte = (hoje: string, m = meso(), r = regs) =>
    periodosPersonalizados(historico(r, m).planos, r, undefined, undefined, '2026-11-02', '2026-11-15', Date.parse(`${hoje}T00:00Z`) / 86_400_000)!
  const desenho = (x: ReturnType<typeof recorte>) => renderToStaticMarkup(<GraficoVolumeHistorico blocos={x.grafico} carga />)
  const d = (html: string) => html.match(/<path d="([^"]*)" fill="none" stroke="var\(--color-marca-400\)"/)![1]

  it.each([['dentro do intervalo', '2026-11-12'], ['fim é hoje', '2026-11-15'], ['fim no futuro', '2026-11-03']])('%s: mantém valores e pontos, sem linha', (_, hoje) => {
    const aberto = recorte(hoje), html = desenho(aberto)
    expect(aberto.atual).toMatchObject({ total: 900, parcial: true })
    expect(aberto.pct).toBeNull()
    expect(aberto.grafico.flatMap((b) => b.kg)).toEqual([400, 500])
    expect(d(html)).not.toContain('L')
    expect(d(html).match(/M/g)).toHaveLength(2)
    expect(html).toContain('período em andamento')
  })
  it('controle: intervalo encerrado liga os mesmos pontos', () => {
    const fechado = recorte('2026-11-16'), html = desenho(fechado)
    expect(fechado.atual.parcial).toBe(false)
    expect(d(html)).toContain('L')
    expect(html).not.toContain('em andamento')
  })
  it('encerrado com drop faltando continua sem linha', () => {
    const m: Meso = { ...meso(), metodos: [1, 2, 3].map((semana) => ({ ativo: true, semana, treino: 1, exercicio: 1, metodo: 'Dropset', escopo: 'Série específica', serie: 2, etapas: 1 }) as AplicacaoMetodo) }
    const r = [reg(1, [20, 20, 10], undefined, {}, m), reg(2, [20, 20], undefined, {}, m)]
    expect(d(desenho(recorte('2026-11-16', m, r)))).not.toContain('L')
  })
})

// Codex P2 na #550: a mini do Rest-pause é identificada pelo papel no snapshot daquele registro, não pelo índice s3.
describe('identidade da mini do rest-pause na cobertura', () => {
  type M = Partial<AplicacaoMetodo> | null
  const DROP: M = { metodo: 'Dropset', etapas: 1 }
  const REST: M = { metodo: 'Rest-pause', blocos: 2, repsPorBloco: 3 }
  // Um método (ou nenhum) e um nº de séries por semana.
  const plano = (porSemana: M[] | M[][], series = [2, 2, 2]): Meso => {
    const linhas = series.map((n) => Array.from({ length: n }, () => 10))
    return {
      ...meso(), progressao: { principais: linhas, auxiliares: linhas },
      metodos: porSemana.flatMap((ms, i) => [ms].flat().flatMap((m) => (m ? [{ ativo: true, semana: i + 1, treino: 1, exercicio: 1, escopo: 'Série específica', serie: 2, ...m } as AplicacaoMetodo] : []))),
    }
  }
  const r = (m: Meso, w: number, cargas: number[], reps?: Record<string, number>, extra: Partial<RegistroEvolucao> = {}) =>
    reg(w, cargas, undefined, { ...(reps && { reps: { a: reps } }), ...extra }, m)
  // Compara as semanas 2 e 3, tendo a semana 1 só como histórico: resumo por semana, por datas e a linha do gráfico.
  const s2s3 = (m: Meso, regs: RegistroEvolucao[]) => {
    const datas = periodosPersonalizados(historico(regs, m).planos, regs, undefined, undefined, '2026-11-16', '2026-11-22', Date.parse('2026-12-22T00:00Z') / 86_400_000)!
    const trechos = linha(regs, m).match(/[ML]/g)!
    return { semanal: periodosVolume(blocosHistorico(historico(regs, m)), 1, 3).pct, datas: datas.pct, liga: trechos.at(-1) === 'L' }
  }
  const compara = (m: Meso, regs: RegistroEvolucao[]) => {
    const x = s2s3(m, regs)
    expect(x.semanal).toBeCloseTo(25)
    expect(x.datas).toBeCloseTo(25)
    expect(x.liga).toBe(true)
  }
  const naoCompara = (m: Meso, regs: RegistroEvolucao[]) => expect(s2s3(m, regs)).toEqual({ semanal: null, datas: null, liga: false })

  it('coluna s3 que foi drop não vira histórico de mini', () => {
    const m = plano([DROP, REST, REST])
    compara(m, [r(m, 1, [20, 20, 10], { s3: 10 }), r(m, 2, [20, 20]), r(m, 3, [25, 25])])
  })
  it('coluna s3 que foi série-base não vira histórico de mini', () => {
    const m = plano([null, REST, REST], [3, 2, 2])
    compara(m, [r(m, 1, [20, 20, 20], { s3: 10 }), r(m, 2, [20, 20]), r(m, 3, [25, 25])])
  })
  it('registro sem snapshot não ensina que a coluna era mini', () => {
    const m = plano([REST, REST, REST])
    compara(m, [r(m, 1, [20, 20, 10], { s3: 3 }, { prescricaoRegistrada: undefined }), r(m, 2, [20, 20]), r(m, 3, [25, 25])])
  })
  it('mini real: só numa janela suprime; nas duas compara', () => {
    const m = plano([REST, REST, REST])
    naoCompara(m, [r(m, 2, [20, 20, 20], { s3: 3 }), r(m, 3, [25, 25])])
    compara(m, [r(m, 2, [20, 20, 20], { s3: 3 }), r(m, 3, [25, 25, 25], { s3: 3 })])
  })
  it('mini anotada antes continua cobrada quando o rest-pause muda de série', () => {
    const m = plano([{ ...REST, serie: 1 }, REST, REST])
    naoCompara(m, [r(m, 1, [20, 20, 20], { s3: 3 }), r(m, 2, [20, 20]), r(m, 3, [25, 25])])
  })
  it('rest-pause em duas séries, só a mini da última anotada: cobertura igual não bloqueia', () => {
    const dois: M[] = [{ ...REST, serie: 1 }, REST]
    const m = plano([dois, dois, dois])
    // colunas: s3 = mini da S1 (nunca anotada), s4 = mini da S2
    const com = (w: number, kg: number) => reg(w, [], undefined, { cargas: { a: { s1: kg, s2: kg, s4: kg } }, reps: { a: { s4: 3 } } }, m)
    compara(m, [com(2, 20), com(3, 25)])
  })
  it('semana sem método não cobra mini e compara', () => {
    const m = plano([REST, null, null])
    compara(m, [r(m, 1, [20, 20, 20], { s3: 3 }), r(m, 2, [20, 20]), r(m, 3, [25, 25])])
  })
})
