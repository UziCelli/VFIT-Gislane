// #549 (PR2): copiar métodos entre ocorrências do MESMO exercício no mesmo mesociclo. Funções puras: só montam o
// `meso.metodos` novo; cargas, registros, divisão e progressão não são tocados. A posição gravada é a do plano
// (divisão com trocas, depois adições, sem `meso.ordens`); a ordem do dia só serve para mostrar e conferir grupos.
import {
  emGrupo, isometrico, limparMetodo, linhasDoExercicio, metodosDaSessao, ordemDoTreino, planoDoDia,
  prescreverSessao, salvarLinha, serieDoDrop, totalCerto, type AplicacaoMetodo, type Meso, type Metodo, type SlotSessao,
} from '../../../engine'
import type { MaquinaTreino } from '../../../engine/aparelho'
import { chaveExercicio, resolverExercicio } from '../../../data/catalogo'
import { doisLados } from '../../../lib/lados'

export interface OrigemCopia { treino: number; pos: number; metodo: Metodo; semanas: number[] }
export interface DestinoCopia { treino: number; slotId: string }
export interface PosicaoNaSemana { pos: number; semanas: number[] }
// `posicoes`: o lugar que o coach vê no treino, semana a semana (a gravação usa o índice de armazenamento).
export interface Candidato extends DestinoCopia { nome: string; semanas: number[]; posicoes: PosicaoNaSemana[]; ambiguo: boolean }
export interface NaoEquivalente extends DestinoCopia { nome: string; semanas: number[]; posicoes: PosicaoNaSemana[]; motivo: string }
export type Situacao = 'aplica' | 'substitui' | 'jaTem' | 'conflito' | 'pulada'
export interface ItemCopia {
  situacao: Situacao
  treino: number // destino
  nome: string
  metodo: Metodo
  semana: number
  motivo?: string
  afetados?: string[] // exercícios que perdem o método atual se substituir
  suspenso?: boolean // copiado, mas o polimento do dia não o executa
}
export type Protegido = (semana: number, treino: number) => boolean

// Escala física da máquina, sem rótulo. Só se igualam os defaults documentados em engine/aparelho: polia 1:1,
// carga não por lado, mínimo = um incremento, sem plaquinhas, nível sem kg anotado.
function escala(m: MaquinaTreino | undefined) {
  if (!m) return null
  const comum = [m.ref, m.tipo, m.unidade, m.polia ?? '1:1', m.porLado ?? false]
  return m.unidade === 'kg'
    ? [...comum, m.incremento, m.minimo ?? m.incremento, m.maximo ?? null, [...(m.complementos ?? [])].sort((a, b) => a - b)]
    : [...comum, m.niveis, Array.from({ length: m.niveis }, (_, i) => m.kgNivel?.[i] ?? null)]
}

// Identidade de execução: catálogo (já separa variante e equipamento) ou o cadastro do coach, mais modo/unidade,
// lados e máquina. Texto livre sem cadastro não tem identidade: nome igual não basta.
function partes(slot: SlotSessao) {
  const base = resolverExercicio(slot.nome)
  if (!base && !slot.resumo) return null
  const cadastro = base ? null : [slot.resumo!.equipamento, slot.resumo!.lateralidade, [...slot.resumo!.modo].sort(), slot.resumo!.unidade]
  return { exercicio: chaveExercicio(slot.nome), cadastro, tempo: isometrico(slot), lados: doisLados(slot), maquina: escala(slot.maquina) }
}
export function identidade(slot: SlotSessao): string | null {
  const p = partes(slot)
  return p && JSON.stringify(p)
}

// Por que dois slots do mesmo exercício não servem um ao outro.
function diferenca(a: SlotSessao, b: SlotSessao): string {
  const x = partes(a)
  const y = partes(b)
  if (!x || !y) return 'sem identidade no catálogo ou cadastro'
  if (x.lados !== y.lados) return 'um é por lado, o outro não'
  if (x.tempo !== y.tempo) return 'um é por tempo, o outro por repetições'
  if (JSON.stringify(x.maquina) !== JSON.stringify(y.maquina)) return 'máquina diferente ou com outra configuração'
  return 'cadastro diferente'
}
const mesmoExercicio = (a: SlotSessao, b: SlotSessao) => chaveExercicio(a.nome) === chaveExercicio(b.nome)

// Plano na ordem de armazenamento (o índice + 1 é o `exercicio` dos métodos).
const plano = (meso: Meso, w: number, t: number) => planoDoDia({ ...meso, ordens: undefined }, w, t)
const semanasDoMeso = (meso: Meso) => Array.from({ length: meso.semanas }, (_, i) => i + 1)
const treinos = (meso: Meso) => Array.from({ length: meso.frequencia }, (_, i) => i + 1)
// Lugar do exercício no treino como o coach vê (com `meso.ordens`).
const lugar = (meso: Meso, w: number, t: number, slotId: string) => planoDoDia(meso, w, t).findIndex((s) => s.slotId === slotId) + 1
function somar(posicoes: PosicaoNaSemana[], pos: number, semana: number) {
  const p = posicoes.find((x) => x.pos === pos)
  if (p) p.semanas.push(semana)
  else posicoes.push({ pos, semanas: [semana] })
}

// Semanas da origem em que a posição tem o mesmo exercício que o coach está vendo.
function semanasDaOrigem(meso: Meso, o: OrigemCopia, ident: string) {
  return o.semanas.filter((w) => { const s = plano(meso, w, o.treino)[o.pos - 1]; return s && identidade(s) === ident })
}

// Ocorrências equivalentes nas semanas da origem. `ambiguo`: em alguma semana o treino tem mais de uma.
export function destinosDoMetodo(meso: Meso, origem: OrigemCopia, semana: number): Candidato[] {
  const fonte = plano(meso, semana, origem.treino)[origem.pos - 1]
  const ident = fonte && identidade(fonte)
  if (!ident) return []
  const achados = new Map<string, Candidato>()
  for (const w of semanasDaOrigem(meso, origem, ident)) {
    for (const t of treinos(meso)) {
      const daSemana = plano(meso, w, t)
        .map((s, i) => ({ s, pos: i + 1 }))
        .filter(({ s }) => identidade(s) === ident && !(t === origem.treino && s.slotId === fonte.slotId))
      for (const { s } of daSemana) {
        const chave = `${t}:${s.slotId}`
        const c = achados.get(chave) ?? { treino: t, slotId: s.slotId, nome: s.nome, semanas: [], posicoes: [], ambiguo: false }
        c.semanas.push(w)
        somar(c.posicoes, lugar(meso, w, t, s.slotId), w)
        c.ambiguo ||= daSemana.length > 1
        achados.set(chave, c)
      }
    }
  }
  return [...achados.values()].sort((a, b) => a.treino - b.treino || a.posicoes[0].pos - b.posicoes[0].pos)
}

// Mesmo exercício que não serve (lados, máquina, cadastro, modo): aparece na folha com o motivo.
export function naoEquivalentes(meso: Meso, origem: OrigemCopia, semana: number): NaoEquivalente[] {
  const fonte = plano(meso, semana, origem.treino)[origem.pos - 1]
  if (!fonte) return []
  const ident = identidade(fonte)
  const achados = new Map<string, NaoEquivalente>()
  for (const w of origem.semanas) {
    for (const t of treinos(meso)) {
      for (const s of plano(meso, w, t)) {
        if (!mesmoExercicio(s, fonte) || (t === origem.treino && s.slotId === fonte.slotId)) continue
        if (ident !== null && identidade(s) === ident) continue
        const chave = `${t}:${s.slotId}`
        const c = achados.get(chave) ?? { treino: t, slotId: s.slotId, nome: s.nome, semanas: [], posicoes: [], motivo: diferenca(fonte, s) }
        c.semanas.push(w)
        somar(c.posicoes, lugar(meso, w, t, s.slotId), w)
        achados.set(chave, c)
      }
    }
  }
  return [...achados.values()]
}

// Texto para comparar "é o mesmo método": sem semana, treino, posição e número do grupo; vazios não contam.
const assinatura = (ms: AplicacaoMetodo[]) =>
  ms.map((original) => {
    const { semana: _s, treino: _t, exercicio: _e, grupo: _g, ...m } = limparMetodo(original)
    return JSON.stringify(Object.entries(m).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)))
  }).sort().join('|')

// Uma unidade a copiar numa semana: o método de um exercício, ou o grupo inteiro (um membro por posição).
interface Unidade { metodo: Metodo; membros: { pos: number; entradas: AplicacaoMetodo[] }[] }
function unidadeDaOrigem(meso: Meso, w: number, o: OrigemCopia): Unidade | string {
  const doDia = meso.metodos.filter((m) => m.semana === w && m.treino === o.treino && m.metodo === o.metodo)
  const proprias = doDia.filter((m) => m.exercicio === o.pos)
  if (!proprias.length) return 'sem método nesta semana'
  if (!emGrupo(o.metodo)) return { metodo: o.metodo, membros: [{ pos: o.pos, entradas: proprias }] }
  const grupo = proprias[0].grupo
  if (grupo == null) return 'grupo antigo sem identificação'
  const doGrupo = doDia.filter((m) => m.grupo === grupo)
  const posicoes = [...new Set(doGrupo.map((m) => m.exercicio))]
  if (!totalCerto(o.metodo, posicoes.length)) return 'grupo incompleto na origem'
  return { metodo: o.metodo, membros: posicoes.map((pos) => ({ pos, entradas: doGrupo.filter((m) => m.exercicio === pos) })) }
}

const naOrdemDoDia = (meso: Meso, w: number, t: number, posicoes: number[]) => {
  const ordem = ordemDoTreino(meso, w, t)
  return [...posicoes].sort((a, b) => ordem.indexOf(a) - ordem.indexOf(b))
}

// Posições do destino, uma por membro da origem, na mesma ordem de execução; texto = motivo para pular.
function mapear(meso: Meso, w: number, o: OrigemCopia, u: Unidade, destino: DestinoCopia): { pos: number; entradas: AplicacaoMetodo[]; nome: string }[] | string {
  const origem = plano(meso, w, o.treino)
  const alvo = plano(meso, w, destino.treino)
  const ancora = alvo.findIndex((s) => s.slotId === destino.slotId) + 1
  if (!ancora) return 'o exercício não está no treino nesta semana'
  const daOrigem = new Set(u.membros.map((m) => origem[m.pos - 1]?.slotId))
  const mapa: { de: number; pos: number; entradas: AplicacaoMetodo[]; nome: string }[] = []
  for (const m of u.membros) {
    const slot = origem[m.pos - 1]
    const ident = slot && identidade(slot)
    if (!ident) return `${slot?.nome ?? 'exercício'} sem identidade no catálogo ou cadastro`
    if (m.pos === o.pos) {
      if (identidade(alvo[ancora - 1]) !== ident) return mesmoExercicio(slot, alvo[ancora - 1]) ? `${slot.nome}: ${diferenca(slot, alvo[ancora - 1])}` : 'exercício diferente nesta semana'
      mapa.push({ de: m.pos, pos: ancora, entradas: m.entradas, nome: alvo[ancora - 1].nome })
      continue
    }
    const pares = alvo.map((s, i) => ({ s, pos: i + 1 }))
      .filter(({ s, pos }) => pos !== ancora && identidade(s) === ident && !(destino.treino === o.treino && daOrigem.has(s.slotId)))
    if (pares.length > 1) return `${slot.nome} aparece mais de uma vez no treino`
    if (!pares.length) {
      const parecido = alvo.find((s, i) => i + 1 !== ancora && mesmoExercicio(s, slot) && !(destino.treino === o.treino && daOrigem.has(s.slotId)))
      return parecido ? `${slot.nome}: ${diferenca(slot, parecido)}` : `falta ${slot.nome} no treino`
    }
    mapa.push({ de: m.pos, pos: pares[0].pos, entradas: m.entradas, nome: pares[0].s.nome })
  }
  if (new Set(mapa.map((m) => m.pos)).size !== mapa.length) return 'os membros do grupo não têm pares distintos'
  if (mapa.length > 1) {
    const esperada = naOrdemDoDia(meso, w, o.treino, mapa.map((m) => m.de)).map((de) => mapa.find((m) => m.de === de)!.pos)
    if (esperada.join() !== naOrdemDoDia(meso, w, destino.treino, mapa.map((m) => m.pos)).join()) return 'a ordem do grupo é diferente no treino'
  }
  return mapa
}

// Série fixa que o destino não tem não vira "última" calada.
function seriesIncompativeis(meso: Meso, w: number, t: number, pos: number, entradas: AplicacaoMetodo[]): string | null {
  const n = prescreverSessao(meso, w, t)?.exercicios[ordemDoTreino(meso, w, t).indexOf(pos)]?.n ?? 0
  if (!n) return 'sem séries nesta semana'
  const fixa = entradas.find((e) => e.escopo === 'Série específica' && (e.serie ?? 1) > n)
  if (fixa) return `não há série ${fixa.serie} (são ${n})`
  if (entradas[0].metodo !== 'Dropset') return null
  const series = entradas.map((e) => serieDoDrop(e, n))
  return new Set(series).size < series.length ? 'série fixa coincide com a última' : null
}

// `substituir`: troca o método do MESMO tipo que o destino já tem. Outros tipos ficam como estão.
export function planejarCopia(meso: Meso, origens: OrigemCopia[], destinos: (DestinoCopia & { de?: OrigemCopia })[], protegido: Protegido, semana: number, substituir: boolean): { metodos: AplicacaoMetodo[]; itens: ItemCopia[] } {
  let metodos = meso.metodos
  const itens: (ItemCopia & { posicoes?: number[] })[] = []
  const feitos = new Set<string>() // o mesmo grupo chega uma vez por membro na cópia do treino
  // O que este lote já pôs (ou achou igual) em cada exercício. Dois destinos marcados não podem dividir um membro:
  // o segundo apagaria o que o primeiro acabou de criar, e "substituir" só vale para o que já existia.
  const reservados: { semana: number; treino: number; pos: number; metodo: Metodo }[] = []
  for (const origem of origens) {
    const fonte = plano(meso, semana, origem.treino)[origem.pos - 1]
    const ident = fonte && identidade(fonte)
    if (!fonte || !ident) continue
    const meus = destinos.filter((d) => !d.de || d.de === origem)
    // Mesmo exercício na posição, mas com outra configuração: não copia calado.
    const mudou = origem.semanas.filter((w) => { const s = plano(meso, w, origem.treino)[origem.pos - 1]; return s && mesmoExercicio(s, fonte) && identidade(s) !== ident })
    for (const t of new Set(meus.map((d) => d.treino))) {
      for (const w of mudou) itens.push({ treino: t, nome: fonte.nome, metodo: origem.metodo, semana: w, situacao: 'pulada', motivo: 'na origem, a configuração muda nesta semana' })
      for (const w of semanasDaOrigem(meso, origem, ident)) {
        const alvos = plano(meso, w, t)
        const presentes = meus.filter((d) => d.treino === t && alvos.some((s) => s.slotId === d.slotId))
        const u = unidadeDaOrigem(meso, w, origem)
        const membros = typeof u === 'string' ? `${origem.pos}` : u.membros.map((m) => m.pos).sort().join()
        const base = { treino: t, metodo: origem.metodo, semana: w }
        // Um grupo chega uma vez por membro na cópia do treino: o mesmo motivo aparece uma vez só.
        const pular = (motivo: string, nome: string, alvo = '') => {
          const chave = `${w}|${origem.treino}|${membros}|${origem.metodo}|${t}|${motivo}|${alvo}`
          if (!feitos.has(chave)) itens.push({ ...base, nome, situacao: 'pulada', motivo })
          feitos.add(chave)
        }
        if (protegido(w, t)) { pular('semana encerrada ou treino iniciado', fonte.nome); continue }
        if (typeof u === 'string') { pular(u, fonte.nome); continue }
        if (!presentes.length) { pular('o exercício não está no treino nesta semana', fonte.nome); continue }
        for (const destino of presentes) {
          const escolhido = alvos.find((s) => s.slotId === destino.slotId)!
          let nome = `${lugar(meso, w, t, escolhido.slotId)}. ${escolhido.nome}`
          const alvo = destino.de ? '' : destino.slotId // na cópia do treino, o grupo não repete o motivo
          const mapa = mapear(meso, w, origem, u, destino)
          if (typeof mapa === 'string') { pular(mapa, nome, alvo); continue }
          const posicoes = mapa.map((m) => m.pos)
          nome = naOrdemDoDia(meso, w, t, posicoes).map((p) => `${lugar(meso, w, t, alvos[p - 1].slotId)}. ${alvos[p - 1].nome}`).join(' + ')
          const item = { ...base, nome }
          const chave = `${w}|${origem.treino}|${membros}|${u.metodo}|${t}|${[...posicoes].sort()}`
          if (feitos.has(chave)) continue
          feitos.add(chave)
          const doLote = reservados.find((r) => r.semana === w && r.treino === t && posicoes.includes(r.pos) && (r.metodo === u.metodo || (emGrupo(r.metodo) && emGrupo(u.metodo))))
          if (doLote) { pular(`${alvos[doLote.pos - 1].nome} já entra no ${doLote.metodo} de outro destino marcado`, nome, alvo); continue }
          const reservar = () => reservados.push(...posicoes.map((pos) => ({ semana: w, treino: t, pos, metodo: u.metodo })))
          const invalida = mapa.map((m) => seriesIncompativeis(meso, w, t, m.pos, m.entradas)).find(Boolean)
          if (invalida) { pular(invalida, nome, alvo); continue }

          const doDia = metodos.filter((m) => m.semana === w && m.treino === t)
          // Um exercício fica em no máximo um método de sequência: outro tipo ali é método alheio.
          const alheio = emGrupo(u.metodo) && doDia.find((m) => posicoes.includes(m.exercicio) && emGrupo(m.metodo) && m.metodo !== u.metodo)
          if (alheio) { pular(`já está num ${alheio.metodo}`, nome, alvo); continue }
          const atuais = doDia.filter((m) => m.metodo === u.metodo && posicoes.includes(m.exercicio))
          const gruposAtuais = new Set(atuais.map((m) => m.grupo))
          const atingidos = emGrupo(u.metodo) ? doDia.filter((m) => m.metodo === u.metodo && (posicoes.includes(m.exercicio) || (m.grupo != null && gruposAtuais.has(m.grupo)))) : atuais
          if (atuais.length) {
            const mesmosMembros = new Set(atingidos.map((m) => m.exercicio)).size === posicoes.length && (!emGrupo(u.metodo) || (gruposAtuais.size === 1 && !gruposAtuais.has(undefined)))
            if (mesmosMembros && mapa.every((m) => assinatura(atuais.filter((x) => x.exercicio === m.pos)) === assinatura(m.entradas))) {
              itens.push({ ...item, situacao: 'jaTem', posicoes })
              reservar()
              continue
            }
            const afetados = [...new Set(atingidos.map((m) => m.exercicio))]
              .map((p) => (alvos[p - 1] ? `${lugar(meso, w, t, alvos[p - 1].slotId)}. ${alvos[p - 1].nome}` : `Posição ${p}`))
            if (!substituir) { itens.push({ ...item, situacao: 'conflito', motivo: `já tem ${u.metodo} diferente`, afetados }); continue }
            metodos = salvarLinha(metodos, { treino: t, pos: posicoes[0], metodo: u.metodo, semanas: [], modelo: [], parceiros: posicoes.slice(1) }, [w])
            // Grupo antigo dos outros membros também sai (o de `posicoes[0]` já saiu).
            for (const p of posicoes.slice(1)) metodos = salvarLinha(metodos, { treino: t, pos: p, metodo: u.metodo, semanas: [], modelo: [], parceiros: [] }, [w])
            itens.push({ ...item, situacao: 'substitui', afetados, posicoes })
          } else itens.push({ ...item, situacao: 'aplica', posicoes })

          reservar()
          const grupo = emGrupo(u.metodo)
            ? Math.max(0, ...metodos.filter((m) => m.treino === t && m.semana === w && m.metodo === u.metodo).map((m) => m.grupo ?? 0)) + 1
            : undefined
          metodos = [...metodos, ...mapa.flatMap((m) => m.entradas.map(({ grupo: _g, ...e }) => limparMetodo({ ...e, semana: w, treino: t, exercicio: m.pos, ...(grupo && { grupo }) })))]
        }
      }
    }
  }
  // Polimento/tempo: a regra é a do motor; aqui só se avisa o que ele suspende.
  const novo = { ...meso, metodos }
  return {
    metodos,
    itens: itens.map(({ posicoes, ...i }) => {
      if (!posicoes || !novo.polimentos?.[`${i.semana}-${i.treino}`]) return i
      const ordem = ordemDoTreino(novo, i.semana, i.treino)
      const executados = metodosDaSessao(novo, i.semana, i.treino)
      const suspenso = posicoes.some((p) => !executados.some((m) => m.exercicio === ordem.indexOf(p) + 1 && m.metodo === i.metodo))
      return suspenso ? { ...i, suspenso: true } : i
    }),
  }
}

// Linhas de método de um treino que valem na semana vista (para "copiar o treino"), com todas as semanas delas.
export function origensDoTreino(meso: Meso, treino: number, semana: number): OrigemCopia[] {
  return plano(meso, semana, treino).flatMap((_, i) =>
    linhasDoExercicio(meso.metodos, treino, i + 1).filter((l) => l.semanas.includes(semana))
      .map((l) => ({ treino, pos: i + 1, metodo: l.metodo, semanas: l.semanas })))
}

// Copiar o treino `de` para o `para`: só exercícios com um único par; os outros aparecem com o motivo.
export function parearTreino(meso: Meso, origens: OrigemCopia[], para: number, semana: number) {
  const destinos: (DestinoCopia & { de: OrigemCopia })[] = []
  const semPar: { nome: string; motivo: string }[] = []
  for (const o of origens) {
    const todos = destinosDoMetodo(meso, o, semana).filter((c) => c.treino === para)
    const daOrigem = plano(meso, semana, o.treino)
    const fonte = daOrigem[o.pos - 1]
    const nome = fonte?.nome ?? `Posição ${o.pos}`
    const repetido = fonte && daOrigem.filter((s) => identidade(s) !== null && identidade(s) === identidade(fonte)).length > 1
    if (!todos.length) semPar.push({ nome, motivo: naoEquivalentes(meso, o, semana).find((c) => c.treino === para)?.motivo ?? 'sem exercício equivalente' })
    else if (repetido || todos.some((c) => c.ambiguo)) semPar.push({ nome, motivo: 'mais de um equivalente: copie pela linha do método' })
    else destinos.push(...todos.map((c) => ({ treino: c.treino, slotId: c.slotId, de: o })))
  }
  return { destinos, semPar }
}
