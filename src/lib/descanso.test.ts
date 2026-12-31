import { describe, expect, it, vi } from 'vitest'
import { avisaAoSair, chaveIsometria, criarDonoPush, descreverCronometro, ehIsometria, gravarEstado, lerChaveIsometria, lerEstado, marcosBipes, mmss, cronometroAcabou, sobraNaPausa, numeroNaTela, registroIsometria, vibracaoDoMarco, isometriaCumprida } from './descanso'

const mem = () => {
  const d: Record<string, string> = {}
  return {
    getItem: (k: string) => d[k] ?? null,
    setItem: (k: string, v: string) => void (d[k] = v),
    removeItem: (k: string) => void delete d[k],
  }
}

describe('descanso', () => {
  it('mmss', () => expect(mmss(75)).toBe('1:15'))
  it('bipes de 60 s: 6 marcos nos offsets certos', () => {
    const b = marcosBipes(60)
    expect(b.map((x) => x.em)).toEqual([55, 56, 57, 58, 59, 60])
    expect(b[0].tons[0].freq).toBe(880)
    expect(b[2].tons[0].freq).toBe(1320)
    expect(b[5].tons.map((t) => t.freq)).toEqual([990, 1480])
  })
  it('bipes de 2 s: só 2,1,0', () => expect(marcosBipes(2).map((x) => x.em)).toEqual([0, 1, 2]))
  it('vibração por marco', () => {
    expect(vibracaoDoMarco(3)).toBe(120)
    expect(vibracaoDoMarco(0)).toEqual([400, 150, 400])
    expect(vibracaoDoMarco(4)).toBeNull()
  })
  it('estado salvo: restaura, expira e limpa', () => {
    const a = mem()
    gravarEstado({ slot: 's1', fimEm: 10_000, total: 60, pausadoRestante: null, uid: 'u1' }, a)
    expect(lerEstado(5_000, 'u1', a)?.slot).toBe('s1')
    expect(lerEstado(11_000, 'u1', a)).toBeNull()
    gravarEstado({ slot: 's1', fimEm: null, total: 60, pausadoRestante: 20, uid: 'u1' }, a)
    expect(lerEstado(99_000, 'u1', a)?.pausadoRestante).toBe(20)
    gravarEstado(null, a)
    expect(lerEstado(0, 'u1', a)).toBeNull()
  })
  it('estado de outro uid (ou sem uid, ou sem usuário logado) é ignorado e limpo', () => {
    for (const [salvo, logado] of [
      ['u1', 'u2'],
      [undefined, 'u2'],
      ['u1', null],
    ] as const) {
      const a = mem()
      gravarEstado({ slot: 's1', fimEm: 10_000, total: 60, pausadoRestante: null, uid: salvo }, a)
      expect(lerEstado(5_000, logado, a)).toBeNull()
      expect(a.getItem('forca-descanso')).toBeNull()
    }
  })
  it('estado do mesmo uid fica guardado', () => {
    const a = mem()
    gravarEstado({ slot: 's1', fimEm: 10_000, total: 60, pausadoRestante: null, uid: 'u1' }, a)
    expect(lerEstado(5_000, 'u1', a)?.uid).toBe('u1')
    expect(a.getItem('forca-descanso')).not.toBeNull()
  })
  it('chave por aluno: estados separados e fallback para a chave antiga', () => {
    const a = mem()
    gravarEstado({ slot: 's1', fimEm: 10_000, total: 60, pausadoRestante: null, uid: 'u1' }, a, 'alunoA')
    gravarEstado({ slot: 's2', fimEm: 10_000, total: 60, pausadoRestante: null, uid: 'u1' }, a, 'alunoB')
    expect(lerEstado(5_000, 'u1', a, 'alunoA')?.slot).toBe('s1')
    expect(lerEstado(5_000, 'u1', a, 'alunoB')?.slot).toBe('s2')
    expect(a.getItem('forca-descanso')).toBeNull()
    gravarEstado({ slot: 'velho', fimEm: 10_000, total: 60, pausadoRestante: null, uid: 'u1' }, a)
    expect(lerEstado(5_000, 'u1', a, 'alunoC')?.slot).toBe('velho')
    expect(a.getItem('forca-descanso')).toBeNull() // migrada
  })
})

// #362: isometria e descanso dividem o cronômetro; a chave amarra a contagem à série e ao aluno certos.
describe('isometria no cronômetro', () => {
  const sessao = { mesoId: 'm1', semana: 2, treino: 1 }
  const prancha = { slotId: 'prancha', nome: 'Prancha Frontal Isométrica (cotovelos)', n: 3, reps: [30, 40, 45] }
  const remada = { slotId: 'remada', nome: 'Remada Curvada Barra', n: 3, reps: [10, 10, 10] }

  it('isometria isolada: iniciar a S2 aponta a S2 de 3 com o alvo prescrito dela', () => {
    const chave = chaveIsometria(sessao, 'prancha', 1)
    expect(ehIsometria(chave)).toBe(true)
    expect(lerChaveIsometria(chave, sessao)).toEqual({ slotId: 'prancha', coluna: 1 })
    expect(descreverCronometro(chave, sessao, [prancha])).toEqual({ tipo: 'isometria', serie: 'S2 de 3', alvoS: 40, nome: prancha.nome })
  })
  it('dentro do Biset: a série vai para o exercício isométrico, não para o par', () => {
    const chave = chaveIsometria(sessao, 'prancha', 2)
    expect(descreverCronometro(chave, sessao, [remada, prancha])).toEqual({ tipo: 'isometria', serie: 'S3 de 3', alvoS: 45, nome: prancha.nome })
    // Descanso do Biset (só no último membro) usa o slotId puro: é descanso, nunca isometria.
    expect(descreverCronometro('prancha', sessao, [remada, prancha])).toEqual({ tipo: 'descanso' })
    expect(lerChaveIsometria('prancha', sessao)).toBeNull()
  })
  it('isometria de outro treino, semana ou meso (estado salvo) não aponta série nenhuma desta tela', () => {
    const outra = chaveIsometria({ ...sessao, semana: 1 }, 'prancha', 0)
    expect(lerChaveIsometria(outra, sessao)).toBeNull()
    expect(lerChaveIsometria(chaveIsometria({ ...sessao, mesoId: 'm2' }, 'prancha', 0), sessao)).toBeNull()
    expect(descreverCronometro(outra, sessao, [prancha])).toEqual({ tipo: 'isometria', serie: null, alvoS: null, nome: null })
  })
  it('coluna fora da prescrição não inventa série; etapa de drop vira D1', () => {
    expect(descreverCronometro(chaveIsometria(sessao, 'prancha', 9), sessao, [prancha]).tipo).toBe('isometria')
    expect(descreverCronometro(chaveIsometria(sessao, 'prancha', 9), sessao, [prancha])).toMatchObject({ serie: null, alvoS: null })
    const comDrop = { ...prancha, reps: [30, 30, 30, 20], drops: [{ etapa: 1 }] }
    expect(descreverCronometro(chaveIsometria(sessao, 'prancha', 3), sessao, [comDrop])).toMatchObject({ serie: 'D1', alvoS: 20 })
  })
  it('slotId com ":" continua lido inteiro (a coluna é sempre o último trecho)', () => {
    expect(lerChaveIsometria(chaveIsometria(sessao, 'a:b', 0), sessao)).toEqual({ slotId: 'a:b', coluna: 0 })
    expect(lerChaveIsometria('iso:m1:2:1:prancha:x', sessao)).toBeNull()
  })
  it('aluno certo: a isometria salva de um aluno não aparece no cronômetro de outro; concluída não volta', () => {
    const a = mem()
    const chave = chaveIsometria(sessao, 'prancha', 0)
    gravarEstado({ slot: chave, fimEm: 30_000, total: 30, pausadoRestante: null, uid: 'coach' }, a, 'alunoA')
    expect(lerEstado(10_000, 'coach', a, 'alunoB')).toBeNull()
    expect(lerEstado(10_000, 'coach', a, 'alunoA')?.slot).toBe(chave)
    expect(lerEstado(31_000, 'coach', a, 'alunoA')).toBeNull() // terminou: não reabre a contagem
  })
  it('minimizar: só o descanso mostra aviso ao sair; a isometria não (sem alerta duplicado nem de descanso)', () => {
    expect(avisaAoSair(chaveIsometria(sessao, 'prancha', 0), 10_000)).toBe(false)
    expect(avisaAoSair('prancha', 10_000)).toBe(true)
    expect(avisaAoSair('prancha', null)).toBe(false) // pausado ou acabou
    expect(avisaAoSair(null, 10_000)).toBe(false)
  })
})

describe('push do descanso com vários cronômetros (presencial em grupo)', () => {
  // Aparelho: o mesmo armazenamento sobrevive ao "recarregar" (um criarDonoPush novo, como o singleton do módulo).
  const novo = (arm = mem(), agora = () => 0) => {
    const fx = { agendar: vi.fn(), cancelar: vi.fn() }
    return { fx, arm, push: criarDonoPush(fx, arm, () => agora()) }
  }
  const A = 'aluno:a'
  const B = 'aluno:b'

  it('isometria (iniciar, pausar, parar) de um aluno não apaga o descanso de outro', () => {
    const { fx, push } = novo()
    push.agendar(A, 60_000) // descanso do aluno A
    push.cancelar(B) // B inicia a isometria
    push.cancelar(B) // B pausa / para a isometria
    expect(fx.cancelar).not.toHaveBeenCalled()
    expect(push.dono()).toBe(A)
    push.cancelar(A) // A pula o descanso
    expect(fx.cancelar).toHaveBeenCalledTimes(1)
  })
  it('isometria do mesmo aluno troca o descanso dele: cancela o push', () => {
    const { fx, push } = novo()
    push.agendar(A, 60_000)
    push.cancelar(A)
    expect(fx.cancelar).toHaveBeenCalledTimes(1)
    expect(push.dono()).toBeNull()
  })
  it('Pular de um descanso já substituído não apaga o push do descanso mais novo', () => {
    const { fx, push } = novo()
    push.agendar(A, 60_000)
    push.agendar(B, 90_000) // o alarme agora é o de B
    push.cancelar(A)
    expect(fx.cancelar).not.toHaveBeenCalled()
    push.cancelar(B)
    expect(fx.cancelar).toHaveBeenCalledTimes(1)
  })
  it('Treino remontado do mesmo aluno (sair e voltar no presencial) ainda cancela o próprio alarme', () => {
    const { fx, push } = novo()
    push.agendar('aluno:a', 60_000) // instância antiga
    push.assumir('aluno:a') // instância nova restaura o descanso salvo
    push.cancelar('aluno:a') // Pular depois de voltar
    expect(fx.cancelar).toHaveBeenCalledTimes(1)
  })
  it('recarregar na tela de A não rouba o alarme de B: o dono salvo vale na restauração', () => {
    const antes = novo()
    antes.push.agendar(A, 60_000) // A inicia o descanso
    antes.push.agendar(B, 90_000) // depois B: o alarme pendente é o de B
    const { fx, push } = novo(antes.arm) // recarregou a página
    push.assumir(A) // a tela de A restaura primeiro
    push.assumir(B) // reabre B
    expect(push.dono()).toBe(B)
    push.cancelar(A) // A pula: não mexe no alarme de B
    expect(fx.cancelar).not.toHaveBeenCalled()
    push.cancelar(B) // B pausa/pula: cancela
    expect(fx.cancelar).toHaveBeenCalledTimes(1)
    expect(antes.arm.getItem('forca-descanso-push')).toBeNull()
  })
  it('alarme salvo já vencido ou cancelado: ninguém assume', () => {
    const antes = novo()
    antes.push.agendar(A, 60_000)
    const venc = novo(antes.arm, () => 61_000)
    venc.push.assumir(A)
    expect(venc.push.dono()).toBeNull()
    antes.push.cancelar(A)
    const depois = novo(antes.arm)
    depois.push.assumir(A)
    expect(depois.push.dono()).toBeNull()
  })
  it('sem armazenamento: o primeiro descanso restaurado assume (como antes)', () => {
    const quebrado = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') }, removeItem: () => { throw new Error('x') } }
    const { fx, push } = novo(quebrado)
    push.assumir(A)
    push.assumir(B)
    expect(push.dono()).toBe(A)
    push.cancelar(A)
    expect(fx.cancelar).toHaveBeenCalledTimes(1)
  })
})

// #362: Registrar grava só o tempo feito na série ativa, uma vez por contagem.
describe('registrar isometria', () => {
  const chave = chaveIsometria({ mesoId: 'm1', semana: 2, treino: 1 }, 'prancha', 1)
  const correndo = (fimEm: number, ciclo = 3) => ({ slot: chave, ciclo, total: 30, fimEm, pausadoRestante: null })

  it('alvo 30 s, faltando 16 s: registra 14 s (nem 16, nem 30), na chave da série ativa', () => {
    expect(registroIsometria(correndo(16_000), null, 0)).toEqual({ chave, segundos: 14 })
  })
  it('arredonda ao segundo mais próximo, entre 0 e o alvo', () => {
    expect(registroIsometria(correndo(15_600), null, 0)?.segundos).toBe(14) // 14,4 s
    expect(registroIsometria(correndo(15_400), null, 0)?.segundos).toBe(15) // 14,6 s
    expect(registroIsometria(correndo(30_000), null, 0)?.segundos).toBe(0) // tocou logo ao iniciar
    expect(registroIsometria(correndo(1_000), null, 5_000)?.segundos).toBe(30) // passou do fim antes do tick: o alvo
  })
  it('pausada: usa só o tempo ativo (o restante guardado na pausa)', () => {
    expect(registroIsometria({ slot: chave, ciclo: 3, total: 30, fimEm: null, pausadoRestante: 20 }, null, 999_999)).toEqual({ chave, segundos: 10 })
  })
  it('toque duplo: a mesma contagem não registra de novo; a próxima série registra', () => {
    expect(registroIsometria(correndo(16_000, 3), 3, 0)).toBeNull()
    expect(registroIsometria(correndo(16_000, 4), 3, 0)).toEqual({ chave, segundos: 14 })
  })
  it('descanso, nada rodando ou já parado/zerado: não registra', () => {
    expect(registroIsometria({ ...correndo(16_000), slot: 'prancha' }, null, 0)).toBeNull()
    expect(registroIsometria({ ...correndo(16_000), slot: null }, null, 0)).toBeNull()
    expect(registroIsometria({ ...correndo(16_000), fimEm: null }, null, 0)).toBeNull()
  })
})

describe('isometria cumprida (zero na hora)', () => {
  const chave = chaveIsometria({ mesoId: 'm1', semana: 2, treino: 1 }, 'prancha', 1)
  const e = { slot: chave, ciclo: 3, total: 30, fimEm: 30_000, pausadoRestante: null }

  it('grava a meta quando o zero é visto até 2 s depois do fim', () => {
    expect(isometriaCumprida(e, null, 30_000, true)).toEqual({ chave, segundos: 30 })
    expect(isometriaCumprida(e, 2, 32_000, true)).toEqual({ chave, segundos: 30 })
  })
  it('não marca atrasado, escondido, pausado, parado, já registrado ou descanso comum', () => {
    expect(isometriaCumprida(e, null, 32_001, true)).toBeNull()
    expect(isometriaCumprida(e, null, 30_000, false)).toBeNull()
    expect(isometriaCumprida({ ...e, fimEm: null, pausadoRestante: 0 }, null, 30_000, true)).toBeNull()
    expect(isometriaCumprida({ ...e, slot: null }, null, 30_000, true)).toBeNull()
    expect(isometriaCumprida(e, 3, 30_000, true)).toBeNull() // Registrar veio antes, no mesmo instante
    expect(isometriaCumprida({ ...e, slot: 'a' }, null, 30_000, true)).toBeNull()
    expect(registroIsometria(e, 3, 30_000)).toBeNull() // e o contrário: depois de zerar, Registrar não grava
  })
})

describe('isometria: só no prazo de verdade', () => {
  const chave = 'iso:m:1:1:a:0'
  const e = { slot: chave, ciclo: 1, total: 30, fimEm: 30_000, pausadoRestante: null }
  it('fronteira: nunca antes de fimEm; até 2 s depois', () => {
    for (const agora of [29_501, 29_999]) {
      expect(cronometroAcabou(true, 30_000, agora)).toBe(false)
      expect(isometriaCumprida(e, null, agora, true)).toBeNull()
    }
    for (const agora of [30_000, 32_000]) expect(isometriaCumprida(e, null, agora, true)).toEqual({ chave, segundos: 30 })
    expect(cronometroAcabou(true, 30_000, 30_000)).toBe(true)
    expect(isometriaCumprida(e, null, 32_001, true)).toBeNull()
    expect(isometriaCumprida(e, 1, 30_000, true)).toBeNull() // uma vez por ciclo
  })
  it('descanso comum segue arredondando', () => {
    expect(cronometroAcabou(false, 30_000, 29_600)).toBe(true)
    expect(cronometroAcabou(false, 30_000, 29_400)).toBe(false)
  })
  it('pausa perto do fim guarda o que falta; a retomada acaba no prazo novo', () => {
    const sobra = sobraNaPausa(true, 30_000, 29_700, 0)
    expect(sobra).toBeCloseTo(0.3)
    const fim = 50_000 + sobra * 1000
    expect(cronometroAcabou(true, fim, 50_000)).toBe(false)
    expect(isometriaCumprida({ ...e, fimEm: fim }, null, fim - 1, true)).toBeNull()
    expect(isometriaCumprida({ ...e, fimEm: fim }, null, fim, true)).not.toBeNull()
    expect(sobraNaPausa(false, 30_000, 29_700, 0)).toBe(0) // descanso: o número da tela
    expect(registroIsometria({ ...e, fimEm: null, pausadoRestante: sobra }, null, 0)?.segundos).toBe(30) // Registrar arredonda, como sempre
  })
})

describe('número na tela, vibração e fim no mesmo prazo', () => {
  const fim = 30_000
  // [agora, número exato, número de antes]
  const casos = [[29_000, 1, 1], [29_001, 1, 1], [29_500, 1, 1], [29_501, 1, 0], [29_999, 1, 0], [30_000, 0, 0], [30_001, 0, 0]] as const
  it('isometria em foco só chega a 0 (e ao marco 0) em fimEm; os demais arredondam como antes', () => {
    for (const [agora, exato, antes] of casos) {
      expect(numeroNaTela((fim - agora) / 1000, true), String(agora)).toBe(exato)
      expect(numeroNaTela((fim - agora) / 1000, false), String(agora)).toBe(antes)
      expect(cronometroAcabou(true, fim, agora), String(agora)).toBe(agora >= fim)
      expect(cronometroAcabou(false, fim, agora), String(agora)).toBe(antes === 0)
    }
  })
  it('pausa a 0,3 s mostra 1, vibra o fim uma vez no prazo novo e não repete os marcos', () => {
    // Os marcos saem como no hook: os >= ao número inicial já passaram; cada um dos outros, uma vez.
    const vibrados = (faltaS: number) => {
      const r0 = numeroNaTela(faltaS, true)
      const feitos = new Set([1, 2, 3].filter((m) => m >= r0))
      const saiu: [number, number][] = []
      for (let ms = 0; ms <= faltaS * 1000; ms += 50) {
        const r = numeroNaTela(faltaS - ms / 1000, true)
        for (const m of [3, 2, 1, 0]) if (r <= m && !feitos.has(m)) { feitos.add(m); saiu.push([m, ms]) }
      }
      return saiu
    }
    expect(numeroNaTela(0.3, true)).toBe(1)
    expect(vibrados(0.3)).toEqual([[0, 300]])
    expect(vibrados(5)).toEqual([[3, 2000], [2, 3000], [1, 4000], [0, 5000]])
    expect(marcosBipes(0.3).map((b) => b.em)).toEqual([0.3]) // o tom final também no prazo
    expect(marcosBipes(4.7).at(-1)!.em).toBeCloseTo(4.7)
  })
})
