// Vídeos com prazos por ciclo (#275): entrada ALTERNATIVA do Worker, DESLIGADA. O `wrangler.toml` publica `index.ts`, que não
// importa este arquivo: nada daqui vai no pacote de produção (tests/workerd/modo-desligado.test.ts confere). Hoje só os testes
// usam, com a identidade técnica fictícia. O que falta para ligar: docs/rascunho-ativacao-videos.md.
import { DurableObject } from 'cloudflare:workers'
import { appCheckOk, ehCoach } from './acesso'
import { cors } from './cors'
import { lerCorpoBinario, lerCorpoJson } from './corpo'
import producao, { type Descanso } from './index'
import { chaveDoGoogle, verificarIdToken, type Projeto } from './jwt'
import { ORIENTACAO, VIDEO_COACH } from './mensagens'
import { nomeCoaches, nomeDO, uidOk } from './validar'
import { assinar, conferir, faixa, faltando, idOk, LINK_MS, limitarFaixa, desfazerTransacao, iniciarTransacao, lerMidia, mesoOficial, midiaOficial, marcarPronto, nomeMidia, PARTE, partesDe, podeApagar, publicarOrientacao, retomar, tamanhoParte, TETO_TOTAL, tokenTecnicoEmulador, validarInicio, type Meta, type Quarentena, type Tentativa } from './midiaPrazos'
import { ESPERA_MAX, espera, ORFAO_MS, prazoDe, prazoDoCiclo, SEM_RESPOSTA_MS } from './prazos'

// TECNICO_EMULADOR = "1" liga as rotas daqui. Sem ele, /midia/* responde 404.
type Env = { DESCANSO: DurableObjectNamespace<Descanso>; MIDIA: DurableObjectNamespace<Midia>; VIDEOS?: string; TECNICO_EMULADOR?: string }

const DEZ_MIN = 10 * 60_000
const CONFERIR_MS = 5 * 60_000 // depois de publicar, confere se a confirmação chegou ao objeto
const MAX_TENTATIVAS = 5 // publicações sem desfecho por arquivo; acima disso espera a conferência
const MAX_EVENTOS = 200 // trilha da quarentena na '__cota' (os mais antigos saem)

// Reserva de cota anotada antes de pedir à '__cota' (identidade técnica).
type Reserva = { geracao: string; chave: string; bytes: number; em: number }
// Quarentena vista pela '__cota': só o necessário para contar e auditar, sem uid, id de vídeo ou conteúdo.
type Retido = { projeto: Projeto; geracao?: string; bytes: number; motivo: Quarentena['motivo']; escaladoEm?: number }
type Rastro = { evento: 'entrou' | 'escalou' | 'recuperou' | 'apagou' | 'esquecido'; em: number; projeto: Projeto; geracao?: string; motivo: Quarentena['motivo'] }
const chaveCota = (m: Meta) => `${m.projeto}:${m.id}${m.geracao ? `:${m.geracao}` : ''}`
// Registro anterior à geração: distingue pela hora de criação.
const geracaoDe = (m: Meta) => m.geracao ?? String(m.criadoEm)

// Um vídeo privado por instância (nome: nomeMidia). Guarda `meta` e as partes `p:<n>` de 1 MiB.
// Instâncias especiais: '__chave' (chave HMAC dos links) e '__cota' (bytes guardados no total, teto TETO_TOTAL).
export class Midia extends DurableObject<Env> {
  private chave?: Promise<CryptoKey>

  // Só em '__chave'. CryptoKey não atravessa o RPC entre Worker e Durable Object: a chave é usada aqui dentro.
  // Privado de verdade (#): não vira método RPC; para fora saem só a assinatura e o resultado da conferência.
  #hmac(): Promise<CryptoKey> {
    this.chave ??= (async () => {
      let bruta = await this.ctx.storage.get<ArrayBuffer>('hmac')
      if (!bruta) {
        bruta = crypto.getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer
        await this.ctx.storage.put('hmac', bruta)
      }
      return crypto.subtle.importKey('raw', bruta, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
    })().catch((e) => {
      this.chave = undefined
      throw e
    })
    return this.chave
  }

  async assinarLink(projeto: Projeto, id: string, exp: number): Promise<string> {
    return assinar(await this.#hmac(), projeto, id, exp)
  }

  async conferirLink(p: unknown, id: unknown, exp: unknown, sig: unknown, agora: number): Promise<Projeto | null> {
    return conferir(await this.#hmac(), p, id, exp, sig, agora)
  }

  // Só em '__cota'. `chave` = projeto:id (identidade técnica: projeto:id:geração); o marcador 'l:' faz a limpeza
  // repetida descontar uma vez só. 'r:' guarda os bytes reservados: reservar de novo só ajusta a diferença.
  async reservar(chave: string, bytes: number, marcar = false): Promise<boolean> {
    const antes = marcar ? await this.ctx.storage.get<number>(`r:${chave}`) : undefined
    if (antes === bytes) return true
    const total = (await this.ctx.storage.get<number>('total')) ?? 0
    const novo = total + bytes - (antes ?? 0)
    if (novo > TETO_TOTAL && novo > total) return false
    await this.ctx.storage.delete(`l:${chave}`)
    await this.ctx.storage.put({ total: novo, ...(marcar ? { [`r:${chave}`]: bytes } : {}) }) // um put só: atômico
    return true
  }

  // `nova` = reserva com marcador: sem ele, não há o que descontar.
  async liberar(chave: string, bytes: number, nova = false, motivo: 'apagou' | 'esquecido' = 'apagou') {
    await this.soltarQuarentena(chave, motivo)
    await this.ctx.storage.delete(`o:${chave}`)
    const reservado = await this.ctx.storage.get<number>(`r:${chave}`)
    if (reservado === undefined && (nova || (await this.ctx.storage.get(`l:${chave}`)))) return
    const total = (await this.ctx.storage.get<number>('total')) ?? 0
    // Com marcador não precisa do 'l:' (nem sobra o id do vídeo aqui).
    await Promise.all([
      this.ctx.storage.put({ total: Math.max(0, total - (reservado ?? bytes)), ...(nova ? {} : { [`l:${chave}`]: 1 }) }),
      this.ctx.storage.delete(`r:${chave}`),
    ])
  }

  // Quarentena, contada à parte do total (que continua incluindo os bytes: ocupam espaço). Repetir não soma. Avisos
  // podem chegar fora de ordem: só vale o mais novo ('o:' guarda a última ordem), e nenhum depois de liberar.
  async #vale(chave: string, comGeracao: boolean, ordem: number): Promise<boolean> {
    if (comGeracao ? (await this.ctx.storage.get(`r:${chave}`)) === undefined : await this.ctx.storage.get(`l:${chave}`)) return false
    if (ordem < ((await this.ctx.storage.get<number>(`o:${chave}`)) ?? 0)) return false
    await this.ctx.storage.put(`o:${chave}`, ordem)
    return true
  }

  async reter(chave: string, r: Retido, ordem: number) {
    if (!(await this.#vale(chave, !!r.geracao, ordem))) return
    const antes = await this.ctx.storage.get<Retido>(`q:${chave}`)
    const novos: Rastro['evento'][] = [...(antes ? [] : ['entrou' as const]), ...(r.escaladoEm && !antes?.escaladoEm ? ['escalou' as const] : [])]
    await this.ctx.storage.put({ [`q:${chave}`]: r, ...(await this.#anotar(r, novos)) }) // um put só: registro e trilha
  }

  async recuperarQuarentena(chave: string, comGeracao: boolean, ordem: number) {
    if (await this.#vale(chave, comGeracao, ordem)) await this.soltarQuarentena(chave, 'recuperou')
  }

  async soltarQuarentena(chave: string, evento: 'recuperou' | 'apagou' | 'esquecido') {
    const r = await this.ctx.storage.get<Retido>(`q:${chave}`)
    if (!r) return
    const trilha = await this.#anotar(r, [evento])
    await Promise.all([this.ctx.storage.delete(`q:${chave}`), this.ctx.storage.put(trilha)])
  }

  // A trilha já com os eventos novos (quem chama grava junto com a mudança).
  async #anotar({ projeto, geracao, motivo }: Retido, novos: Rastro['evento'][]) {
    const eventos = [...(await this.trilha()), ...novos.map((evento) => ({ evento, em: Date.now(), projeto, geracao, motivo }))]
    return { eventos: eventos.slice(-MAX_EVENTOS) }
  }

  // Só leitura interna (RPC): nenhuma rota.
  async trilha(): Promise<Rastro[]> {
    return (await this.ctx.storage.get<Rastro[]>('eventos')) ?? []
  }

  async quarentena(projeto: Projeto): Promise<{ itens: number; bytes: number }> {
    const todos = [...(await this.ctx.storage.list<Retido>({ prefix: 'q:' })).values()].filter((r) => r.projeto === projeto)
    return { itens: todos.length, bytes: todos.reduce((s, r) => s + r.bytes, 0) }
  }

  async saldo(): Promise<number> {
    return (await this.ctx.storage.get<number>('total')) ?? 0
  }

  private cota() {
    return this.env.MIDIA.get(this.env.MIDIA.idFromName('__cota'))
  }

  async meta(): Promise<Meta | undefined> {
    return this.ctx.storage.get<Meta>('meta')
  }

  get #tecnico() {
    return this.env.TECNICO_EMULADOR === '1'
  }

  // Começa ou retoma. Devolve as partes que faltam; 'conflito' = outro arquivo com o mesmo id; 'cheio' = sem espaço.
  // Identidade técnica: a reserva de cota é anotada antes (queda no meio: o alarme devolve), cada envio tem a sua
  // geração e um registro já publicado sem arquivo não é recriado.
  async iniciar(m: Pick<Meta, 'projeto' | 'id' | 'autor' | 'alunoId' | 'tipo' | 'bytes' | 'mime'>, publicado = false): Promise<{ faltam: number[] } | 'conflito' | 'cheio'> {
    const atual = await this.meta()
    if (atual) return atual.apagando ? 'conflito' : retomar(atual, m)
    let reserva: Reserva | undefined
    if (this.#tecnico) {
      if (publicado) return 'conflito'
      // "iniciar" concorrente usa a mesma geração: uma reserva só.
      const aberta = await this.ctx.storage.get<Reserva>('reserva')
      const geracao = aberta?.geracao ?? crypto.randomUUID()
      reserva = { geracao, chave: `${m.projeto}:${m.id}:${geracao}`, bytes: m.bytes, em: Date.now() }
      await this.ctx.storage.put('reserva', reserva)
      await this.#alarmeAte(reserva.em + ORFAO_MS)
    }
    try {
      if (!(await this.cota().reservar(reserva?.chave ?? `${m.projeto}:${m.id}`, m.bytes, !!reserva))) return 'cheio'
    } catch (e) {
      // Pode ter reservado e perdido a resposta. Se um apagar já levou a anotação desta geração, anota a devolução.
      if (reserva && (await this.meta())?.geracao !== reserva.geracao && (await this.ctx.storage.get<Reserva>('reserva'))?.geracao !== reserva.geracao) {
        await this.ctx.storage.put(`dev:${reserva.chave}`, reserva.bytes)
        await this.#alarmeAte(Date.now() + 60_000)
      }
      throw e
    }
    if (reserva) {
      // Durante a reserva pode ter rodado outro "iniciar" ou um apagar: se esta geração já não vale, devolve.
      const depois = await this.meta()
      const vale = depois
        ? !depois.apagando && depois.geracao === reserva.geracao
        : (await this.ctx.storage.get<Reserva>('reserva'))?.geracao === reserva.geracao
      if (!vale) {
        await this.ctx.storage.put(`dev:${reserva.chave}`, reserva.bytes)
        await this.#esvaziar(reserva.geracao)
      }
      if (depois) return depois.apagando ? 'conflito' : retomar(depois, m)
      if (!vale) return 'conflito'
    }
    const meta: Meta = { ...m, partes: partesDe(m.bytes), recebidas: [], criadoEm: Date.now(), completo: false, avisado: false, ...(reserva ? { geracao: reserva.geracao } : {}) }
    await this.#salvar(meta) // envio largado no meio some em 24 h
    await this.ctx.storage.delete('reserva') // só depois da meta: uma queda no meio não perde a reserva
    return { faltam: faltando(meta) }
  }

  // Antecipa o alarme, nunca adia o que já está programado.
  async #alarmeAte(quando: number) {
    const atual = await this.ctx.storage.getAlarm()
    if (atual === null || atual > quando) await this.ctx.storage.setAlarm(quando)
  }

  // Cota a devolver ('dev:<chave>'): fica anotada, com alarme, até a devolução dar certo.
  async #devolver() {
    const pendentes = await this.ctx.storage.list<number>({ prefix: 'dev:' })
    if (!pendentes.size) return
    await this.#alarmeAte(Date.now() + 60_000)
    for (const [k, bytes] of pendentes) {
      await this.cota().liberar(k.slice(4), bytes, true)
      await this.ctx.storage.delete(k)
    }
  }

  // Fim do envio `geracao` (identidade técnica). Se durante as esperas começou outro, não toca nele.
  async #esvaziar(geracao: string | undefined) {
    await this.#devolver()
    const meta = await this.meta()
    if (meta ? geracaoDe(meta) !== geracao : await this.ctx.storage.get('reserva')) return
    if ((await this.ctx.storage.list({ prefix: 'dev:', limit: 1 })).size) return // o alarme resolve
    await this.ctx.storage.deleteAll()
    await this.ctx.storage.deleteAlarm()
  }

  async parte(uid: string, n: number, dados: ArrayBuffer): Promise<200 | 400 | 403 | 404 | 409> {
    const m = await this.meta()
    if (!m || m.apagando) return 404
    if (m.autor !== uid) return 403
    if (m.completo || m.selado) return 409
    if (!Number.isInteger(n) || n < 0 || n >= m.partes || dados.byteLength !== tamanhoParte(m.bytes, n)) return 400
    await this.ctx.storage.put(`p:${n}`, dados)
    if (!m.recebidas.includes(n)) await this.ctx.storage.put('meta', { ...m, recebidas: [...m.recebidas, n] })
    return 200
  }

  // Grava a meta e programa o alarme no menor prazo. Registro antigo (sem prontoEm) mantém o alarme que já tem.
  async #salvar(m: Meta) {
    await this.ctx.storage.put('meta', m)
    const devendo = (await this.ctx.storage.list({ prefix: 'dev:', limit: 1 })).size
    // Em quarentena o prazo não programa nada: só a próxima consulta.
    const quando = Math.min(m.quarentena ? Infinity : prazoDe(m), m.conferirEm ?? Infinity, devendo ? Date.now() + 60_000 : Infinity)
    if (Number.isFinite(quando)) await this.ctx.storage.setAlarm(quando)
  }

  async concluir(uid: string, agora: number): Promise<'ok' | 'faltam' | 403 | 404> {
    const m = await this.meta()
    if (!m || m.apagando) return 404
    if (m.autor !== uid) return 403
    if (m.completo) return 'ok'
    if (faltando(m).length) return 'faltam'
    await this.#salvar({ ...m, completo: true, prontoEm: agora }) // hora provisória até `confirmar`
    return 'ok'
  }

  // Identidade técnica: fecha as partes antes de publicar. Não libera o vídeo.
  async selar(uid: string, agora: number): Promise<'ok' | 'faltam' | 403 | 404> {
    const m = await this.meta()
    if (!m || m.apagando) return 404
    if (m.autor !== uid) return 403
    if (m.completo) return 'ok'
    if (faltando(m).length) return 'faltam'
    await this.#salvar({ ...m, selado: true, conferirEm: agora + CONFERIR_MS })
    return 'ok'
  }

  // Publicação confirmada no Firestore, com a hora do servidor. Exige o arquivo inteiro. Com a identidade técnica,
  // repetir não troca os horários já confirmados.
  async confirmar(prontoEm: number, fimCiclo?: number, mesoId?: string, editadoEm?: number): Promise<'ok' | 'ausente' | 'faltam'> {
    const m = await this.meta()
    if (!m || m.apagando) return 'ausente'
    if (faltando(m).length) return 'faltam'
    if (this.#tecnico && m.completo) return 'ok'
    const { selado: _s, conferirEm, publicando, tentativas: _t, quarentena: _q, ...resto } = m
    // Publicado: as tentativas de publicar acabaram. A de primeira resposta segue aberta.
    const abertas = m.primeiraRespostaEm === undefined ? publicando?.filter((t) => t.resposta) : undefined
    await this.#salvar({ ...resto, ...(abertas?.length ? { publicando: abertas, conferirEm } : {}), completo: true, prontoEm, fimCiclo: m.fimCiclo ?? fimCiclo, mesoId: m.mesoId ?? mesoId, ...(editadoEm ? { cicloEditadoEm: editadoEm } : {}) })
    await this.#contabilizar()
    return 'ok'
  }

  // Identidade técnica: marca a tentativa (com a transação dela) logo antes do :commit. Enquanto houver tentativa sem
  // desfecho, nada apaga o arquivo (menos o /esquecer). Cada uma tem a sua marca: resolver uma não libera a outra.
  async #marcar(m: Meta, agora: number, transacao: string, resposta?: boolean): Promise<number | 'cheio'> {
    const abertas = m.publicando ?? []
    if (abertas.length >= MAX_TENTATIVAS) return 'cheio'
    const marca = Math.max(agora, ...abertas.map((t) => t.marca + 1))
    await this.#salvar({ ...m, publicando: [...abertas, { marca, transacao, ...(resposta ? { resposta } : {}) }], conferirEm: marca + CONFERIR_MS })
    return marca
  }

  // null = não publicar (apagado, cancelado, já confirmado ou tentativas demais em aberto).
  async comecarPublicacao(agora: number, transacao: string): Promise<number | null> {
    const m = await this.meta()
    if (!m || m.apagando || !m.selado || m.completo) return null
    const r = await this.#marcar(m, agora, transacao)
    return r === 'cheio' ? null : r
  }

  // Execução: a primeira resposta está sendo gravada. null = nada a proteger aqui; 'cheio' = não gravar.
  async aguardarResposta(agora: number, transacao: string): Promise<number | 'cheio' | null> {
    const m = await this.meta()
    if (!m || m.apagando || m.primeiraRespostaEm !== undefined || (m.completo && m.prontoEm === undefined)) return null
    return this.#marcar(m, agora, transacao, true)
  }

  // Recusa definitiva conferida na leitura oficial: aquela tentativa não grava mais nada.
  async desistir(marca: number) {
    const m = await this.meta()
    if (!m?.publicando) return
    const { publicando, ...resto } = m
    const abertas = publicando.filter((t) => t.marca !== marca)
    await this.ctx.storage.put('meta', { ...resto, ...(abertas.length ? { publicando: abertas } : {}) })
  }

  // Primeira resposta vinculada: só conta antes do corte e uma vez só.
  // 'incompleto' = a publicação deste vídeo ainda não foi adotada aqui: guarda a hora, que passa a valer no `confirmar`.
  async responder(em: number): Promise<'ok' | 'ausente' | 'incompleto'> {
    const m = await this.meta()
    if (!m || m.apagando) return 'ausente'
    if (!m.completo) {
      await this.#salvar({ ...m, primeiraRespostaEm: m.primeiraRespostaEm ?? em, conferirEm: m.conferirEm ?? Date.now() + CONFERIR_MS }) // garante o alarme
      return 'incompleto'
    }
    if (m.prontoEm === undefined || m.primeiraRespostaEm !== undefined || !(em < m.prontoEm + SEM_RESPOSTA_MS)) return 'ok'
    const { conferirEm: _, publicando: _p, tentativas: _t, quarentena: _q, ...resto } = m
    await this.#salvar({ ...resto, primeiraRespostaEm: em })
    await this.#contabilizar()
    return 'ok'
  }

  // O coach mudou (ou apagou: fim null) o ciclo da orientação. Leitura mais antiga que a já aplicada não vale.
  async ajustarCiclo(fim: number | null, editadoEm: number, agora: number) {
    const m = await this.meta()
    if (!m || m.apagando || m.fimCiclo === undefined || editadoEm < (m.cicloEditadoEm ?? 0)) return
    const novo = prazoDoCiclo(m.fimCiclo, fim, editadoEm, agora)
    if (novo !== m.fimCiclo || editadoEm !== m.cicloEditadoEm) await this.#salvar({ ...m, fimCiclo: novo, cicloEditadoEm: editadoEm })
  }

  // Controle de duplicata: true só na primeira vez (o aviso sai uma vez por vídeo, mesmo com "concluir" repetido).
  async primeiroAviso(): Promise<boolean> {
    const m = await this.meta()
    if (!m || m.avisado) return false
    await this.ctx.storage.put('meta', { ...m, avisado: true })
    return true
  }

  async ler(inicio: number, fim: number, agora: number): Promise<Uint8Array | null> {
    const m = await this.meta()
    if (!m?.completo || m.apagando || m.quarentena || agora >= prazoDe(m)) return null
    const de = Math.floor(inicio / PARTE)
    const ate = Math.floor(fim / PARTE)
    const chaves = Array.from({ length: ate - de + 1 }, (_, k) => `p:${de + k}`)
    const partes = await this.ctx.storage.get<ArrayBuffer>(chaves)
    const out = new Uint8Array(fim - inicio + 1)
    let pos = 0
    for (let n = de; n <= ate; n++) {
      const p = partes.get(`p:${n}`)
      if (!p) return null
      const ini = n === de ? inicio - n * PARTE : 0
      const fi = n === ate ? fim - n * PARTE + 1 : p.byteLength
      out.set(new Uint8Array(p, ini, fi - ini), pos)
      pos += fi - ini
    }
    return out
  }

  // Cancelar do autor: só apaga se o arquivo ainda não está completo nem tem publicação em curso. Roda na mesma
  // instância que `concluir`/`comecarPublicacao`: depois do cancelamento, eles não publicam.
  async cancelar(uid: string): Promise<'ok' | 'completo' | 'publicando' | 403> {
    const m = await this.meta()
    if (m && m.autor !== uid) return 403
    if (m?.completo) return 'completo'
    return this.remover()
  }

  // Apagar pedido por uma pessoa (autor ou coach).
  async remover(): Promise<'ok' | 'publicando'> {
    if ((await this.meta())?.publicando?.length) return 'publicando'
    await this.#apagar()
    return 'ok'
  }

  // Incondicional (Limpeza LGPD): leva também um envio que tenha começado durante a própria limpeza.
  async apagar() {
    await this.#apagar(true)
    if (this.#tecnico && ((await this.meta()) || (await this.ctx.storage.get('reserva')))) await this.apagar()
  }

  async #apagar(esquecido = false) {
    const m = await this.meta()
    if (m) return this.#limpar(esquecido && this.#tecnico ? { ...m, esquecido } : m, Date.now())
    const r = await this.ctx.storage.get<Reserva>('reserva')
    // A reserva vira devolução antes de qualquer espera: o "iniciar" em curso desiste em vez de gravar a meta.
    if (r) await Promise.all([this.ctx.storage.put(`dev:${r.chave}`, r.bytes), this.ctx.storage.delete('reserva')])
    await this.#esvaziar(undefined)
  }

  // Pode parar em qualquer passo e rodar de novo: a marca e o alarme de segurança vêm antes de tudo.
  async #limpar(m: Meta, agora: number) {
    await this.ctx.storage.put('meta', { ...m, apagando: true })
    await this.ctx.storage.setAlarm(agora + 60_000)
    await this.cota().liberar(chaveCota(m), m.bytes, !!m.geracao, m.esquecido ? 'esquecido' : 'apagou')
    if (this.#tecnico) return this.#esvaziar(geracaoDe(m))
    await this.ctx.storage.deleteAll()
    await this.ctx.storage.deleteAlarm()
  }

  // Órfão (não terminou em 24 h) ou fim do prazo: apaga o arquivo. O documento no Firestore fica (histórico).
  async alarm() {
    await this.vencer(Date.now())
  }

  // O alarme, com o relógio de fora (testes). Sem identidade técnica não há releitura: só o prazo guardado vale.
  // Com ela, só apaga com o estado oficial confirmado; na incerteza guarda (vencido não toca) e tenta de novo.
  async vencer(agora: number) {
    await this.#vencer(agora)
    await this.#contabilizar()
  }

  async #vencer(agora: number) {
    await this.#devolver()
    let m = await this.meta()
    if (!m) {
      // Reserva recente é um "iniciar" em curso (o alarme pode ter vindo antes, por outra devolução).
      const r = await this.ctx.storage.get<Reserva>('reserva')
      if (r && agora < r.em + ORFAO_MS) return this.#alarmeAte(r.em + ORFAO_MS)
      return this.#apagar()
    }
    // Registro antigo (sem prontoEm): o alarme gravado no concluir É o prazo.
    if (m.apagando || (m.completo && m.prontoEm === undefined)) return this.#limpar(m, agora)
    if (!this.#tecnico) return prazoDe(m) > agora ? this.#salvar(m) : this.#limpar(m, agora)
    let vencido = prazoDe(m) <= agora
    const conferir = !!m.quarentena || (m.conferirEm ?? Infinity) <= agora || (vencido && ((!m.completo && m.selado) || !!m.publicando?.length))
    if (!conferir && !vencido) return this.#salvar(m)
    let certo = conferir ? await this.#reconciliar(agora) : true
    const geracao = geracaoDe(m)
    m = await this.meta() // durante a leitura o registro pode ter mudado
    if (!m || geracaoDe(m) !== geracao) return // outro envio tem o próprio alarme
    if (m.apagando) return this.#limpar(m, agora)
    if (certo && m.completo && !m.publicando?.length && (prazoDe(m) <= agora || m.quarentena)) {
      certo = await this.#conferirPrazo(m, agora)
      m = await this.meta()
      if (!m || geracaoDe(m) !== geracao) return
      if (m.apagando) return this.#limpar(m, agora)
    }
    vencido = prazoDe(m) <= agora
    const pendente = !certo || !!m.publicando?.length
    if (pendente && (vencido || m.quarentena)) return this.#reter(agora)
    if (vencido) return this.#limpar(m, agora)
    const { quarentena: _, tentativas, conferirEm: _c, ...resto } = m
    if (!pendente) return this.#salvar(resto)
    // Ainda no prazo, com algo em aberto: confere de novo, cada vez mais espaçado.
    const t = tentativas ?? 0
    await this.#salvar({ ...resto, tentativas: t + 1, conferirEm: agora + Math.max(CONFERIR_MS, espera(t)) })
  }

  // Vencido que não dá para decidir: quarentena. Espera crescente (até ESPERA_MAX), sem limite de vezes; quando chega
  // ao teto, marca a escalada uma vez.
  async #reter(agora: number) {
    const m = await this.meta()
    if (!m || m.apagando) return
    const t = m.tentativas ?? 0
    const q = m.quarentena
    const escaladoEm = q?.escaladoEm ?? (espera(t) >= ESPERA_MAX ? agora : undefined)
    const quarentena: Quarentena = { desde: q?.desde ?? agora, motivo: m.publicando?.length ? 'tentativa' : 'leitura', consultas: (q?.consultas ?? 0) + 1, ...(escaladoEm ? { escaladoEm } : {}) }
    await this.ctx.storage.put('meta', { ...m, quarentena, tentativas: t + 1, conferirEm: agora + espera(t) })
    await this.ctx.storage.setAlarm(agora + espera(t))
  }

  // Reflete a quarentena na '__cota'. 'contabil' = ordem do último aviso e se pode haver registro lá: um aviso atrasado
  // não desfaz o seguinte. Falha não apaga nada nem tira o alarme: a próxima consulta repete.
  async #contabilizar() {
    if (!this.#tecnico) return
    const m = await this.meta()
    if (!m || m.apagando) return // a liberação da cota tira o registro
    const antes = await this.ctx.storage.get<{ ordem: number; pendente: boolean }>('contabil')
    if (!m.quarentena && !antes?.pendente) return
    const ordem = (antes?.ordem ?? 0) + 1
    const chave = chaveCota(m)
    await this.ctx.storage.put('contabil', { chave, ordem, pendente: true })
    try {
      if (m.quarentena) {
        const { motivo, escaladoEm } = m.quarentena
        await this.cota().reter(chave, { projeto: m.projeto, geracao: m.geracao, bytes: m.bytes, motivo, escaladoEm }, ordem)
      } else {
        await this.cota().recuperarQuarentena(chave, !!m.geracao, ordem)
        // Outro aviso saiu no meio, ou o mesmo id já é outro envio (a ordem recomeça): a pendência já não é esta.
        const agora = await this.ctx.storage.get<{ chave: string; ordem: number }>('contabil')
        if (agora?.chave === chave && agora.ordem === ordem) await this.ctx.storage.put('contabil', { chave, ordem, pendente: false })
      }
    } catch {
      if (!m.quarentena) await this.#alarmeAte(Date.now() + 60_000)
    }
  }

  // Depois de uma espera externa: o objeto ainda guarda este envio? (o mesmo id pode já ser outro)
  async #mesma(m: Meta): Promise<boolean> {
    const atual = await this.meta()
    return !!atual && geracaoDe(atual) === geracaoDe(m)
  }

  // A publicação foi confirmada no Firestore e não chegou aqui? Adota o que está lá; nunca publica um rascunho.
  // Uma tentativa só deixa a lista com prova: registro apagado; 'pronto' (ou, na de resposta, a primeira resposta já
  // gravada); ou rollback aceito ANTES desta leitura. O rollback só é pedido depois de CONFERIR_MS.
  // false = leitura incerta (nada muda).
  async #reconciliar(agora: number): Promise<boolean> {
    const m = (await this.meta())!
    const abertas = m.publicando ?? []
    const token = tokenTecnicoEmulador(m.projeto, Math.floor(agora / 1000))
    const invalidas = new Set<number>()
    for (const t of abertas) if (agora - t.marca >= CONFERIR_MS && (await desfazerTransacao(m.projeto, t.transacao, token))) invalidas.add(t.marca)
    const d = await midiaOficial(m.projeto, m.id, token)
    if (d === null || (d !== 'inexistente' && !(d.autor === m.autor && d.tipo === m.tipo && d.bytes === m.bytes))) return false
    const publicada = d !== 'inexistente' && m.selado && d.status === 'pronto' ? d : null
    const meso = publicada?.mesoId && m.tipo === 'orientacao' ? await mesoOficial(m.projeto, publicada.mesoId, token) : undefined
    if (meso === null || meso === 'malformado' || (typeof meso === 'object' && meso.alunoId !== publicada!.alunoId)) return false
    if (!(await this.#mesma(m))) return false
    if (publicada) {
      // Ciclo confirmado como apagado: vence agora.
      const ciclo = meso === 'inexistente' ? { fim: agora, editadoEm: agora } : meso
      await this.confirmar(publicada.prontoEm!, ciclo?.fim, m.tipo === 'orientacao' ? publicada.mesoId : undefined, ciclo?.editadoEm)
    }
    // Depois de adotar: a primeira resposta pode ter chegado antes de a publicação ser confirmada aqui.
    if (d !== 'inexistente' && d.primeiraRespostaEm !== undefined) await this.responder(d.primeiraRespostaEm)
    const provadas = new Set(abertas.filter((t) => d === 'inexistente' || invalidas.has(t.marca) || (t.resposta ? !!d.primeiraRespostaId : d.status === 'pronto')).map((t) => t.marca))
    const atual = await this.meta()
    if (!atual?.publicando) return true
    const { publicando, ...resto } = atual
    const restam = publicando.filter((t) => !provadas.has(t.marca))
    await this.ctx.storage.put('meta', { ...resto, ...(restam.length ? { publicando: restam } : {}) })
    return true
  }

  // Venceu pelo que está guardado: relê a fonte oficial antes de apagar e aplica o que mudou. false = incerto.
  async #conferirPrazo(m: Meta, agora: number): Promise<boolean> {
    const token = tokenTecnicoEmulador(m.projeto, Math.floor(agora / 1000))
    if (m.tipo === 'orientacao') {
      if (!m.mesoId || m.fimCiclo === undefined) return true
      const meso = await mesoOficial(m.projeto, m.mesoId, token)
      if (meso === null || meso === 'malformado') return false
      if (meso === 'inexistente') return true
      // Outro aluno no ciclo só vale se o registro oficial do vídeo diz o mesmo (conta migrada).
      if (meso.alunoId !== m.alunoId) {
        const d = await midiaOficial(m.projeto, m.id, token)
        if (!d || (d !== 'inexistente' && d.alunoId !== meso.alunoId)) return false
      }
      if (await this.#mesma(m)) await this.ajustarCiclo(meso.fim, meso.editadoEm, agora)
    } else if (m.primeiraRespostaEm === undefined) {
      const d = await midiaOficial(m.projeto, m.id, token)
      if (d === null) return false
      if (d !== 'inexistente' && d.primeiraRespostaEm !== undefined && (await this.#mesma(m))) await this.responder(d.primeiraRespostaEm)
    }
    return true
  }
}

export { Descanso } from './index'

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url)
    if (req.method === 'OPTIONS' || !pathname.startsWith('/midia/')) return producao.fetch(req, env as unknown as Parameters<typeof producao.fetch>[1])
    const h = cors(req.headers.get('Origin'))
    const json: Json = (corpo, status = 200, extra = {}) => Response.json(corpo, { status, headers: { ...h, 'Cache-Control': 'no-store', ...extra } })
    if (env.VIDEOS !== '1' || env.TECNICO_EMULADOR !== '1') return json({ erro: 'vídeos desligados' }, 404)
    const token = /^Bearer (\S+)$/.exec(req.headers.get('Authorization') ?? '')?.[1]
    const lerJson: LerJson = async (max) => {
      const r = await lerCorpoJson(req, max)
      return r.status ? json({ erro: r.status === 413 ? 'corpo grande demais' : 'JSON inválido' }, r.status) : r
    }
    return atenderMidia(req, env, pathname, token, Math.floor(Date.now() / 1000), appCheckOk(req.headers.get('X-Firebase-AppCheck')), json, lerJson, {
      coaches: (projeto) => env.DESCANSO.get(env.DESCANSO.idFromName(nomeCoaches(projeto))),
      aluno: (projeto, uid) => env.DESCANSO.get(env.DESCANSO.idFromName(nomeDO(projeto, uid))),
      midia: (projeto, id) => env.MIDIA.get(env.MIDIA.idFromName(nomeMidia(projeto, id))),
    })
  },
}

type Json = (corpo: unknown, status?: number, extra?: Record<string, string>) => Response
type LerJson = (max: number) => Promise<{ corpo: unknown } | Response>
type Inst = {
  aluno: (p: Projeto, uid: string) => DurableObjectStub<Descanso>
  coaches: (p: Projeto) => DurableObjectStub<Descanso>
  midia: (p: Projeto, id: string) => DurableObjectStub<Midia>
}

// Rotas dos vídeos privados (#253). Contrato: docs/plano-videos.md.
// A confirmação anterior pode ter gravado 'pronto' e a resposta se perdido: lê de novo para saber.
// Devolve a hora da publicação (ms); false = não está pronto.
async function jaPronto(projeto: Projeto, id: string, token: string, appCheck?: string): Promise<number | false> {
  const d = await lerMidia(projeto, id, token, fetch, appCheck)
  return !!d && d.status === 'pronto' && (d.prontoEm ?? Date.now())
}

// Aviso uma vez só por vídeo: coaches (execução) ou o aluno (orientação).
async function avisarPublicado(projeto: Projeto, mid: string, uid: string, { aluno, coaches, midia }: Inst) {
  const inst = midia(projeto, mid)
  const m = await inst.meta()
  if (!m || !(await inst.primeiroAviso())) return
  if (m.tipo === 'execucao') {
    const lista = (await coaches(projeto).coaches()).filter((c) => c !== uid)
    await Promise.all(lista.map((c) => aluno(projeto, c).avisar(VIDEO_COACH, 'video', false).catch(() => false)))
  } else {
    await aluno(projeto, m.alunoId).avisar(ORIENTACAO, 'orientacao', false).catch(() => false)
  }
}

// Publicação pelo Worker (só emulador, #275): selar, :commit, reler e só então confirmar. A orientação é publicada
// pela identidade técnica; a execução, com o token do autor. As decisões usam a leitura oficial; o token de quem chama
// decide só a autorização. `ok` exige Firestore e arquivo confirmados; 503 pode ser repetido.
async function publicarPeloWorker(projeto: Projeto, mid: string, uid: string, token: string, appCheck: string | undefined, json: Json, inst: Inst): Promise<Response> {
  const { midia } = inst
  const arquivo = midia(projeto, mid)
  const s = await arquivo.selar(uid, Date.now())
  if (s === 'faltam') return json({ erro: 'faltam partes' }, 409)
  if (s !== 'ok') return json({ erro: 'sem permissão' }, s)
  const semResposta = () => json({ erro: 'não foi possível confirmar o vídeo' }, 503)
  const meu = await lerMidia(projeto, mid, token, fetch, appCheck)
  if (meu === null) return semResposta()
  const m = await arquivo.meta()
  if (!m) return semResposta()
  const orientacao = m.tipo === 'orientacao'
  if (!meu || meu.autor !== uid || meu.tipo !== m.tipo || (orientacao && !meu.mesoId)) return json({ erro: 'sem permissão' }, 403)
  const tecnico = tokenTecnicoEmulador(projeto, Math.floor(Date.now() / 1000))
  const oficial = (id: string) => midiaOficial(projeto, id, tecnico, fetch, appCheck)
  const ler = async () => {
    const x = await oficial(mid)
    return x && x !== 'inexistente' && x.tipo === m.tipo && x.autor === m.autor && x.bytes === m.bytes ? x : null
  }
  const lido = await ler()
  if (!lido) return semResposta()
  let d = lido
  const ciclo = () => mesoOficial(projeto, d.mesoId!, tecnico, fetch, appCheck)

  if (d.status === 'enviando') {
    if (m.completo) return semResposta()
    // Execução que ainda aceita a primeira resposta; false só com confirmação; null = incerto.
    const aceita = async (): Promise<string | false | null> => {
      if (!orientacao || !d.respondeA) return false
      const x = await oficial(d.respondeA)
      if (x === null) return null
      return x !== 'inexistente' && x.tipo === 'execucao' && x.status === 'pronto' && x.alunoId === d.alunoId &&
        x.exercicioId === d.exercicioId && !x.primeiraRespostaId && Date.now() < x.prontoEm! + SEM_RESPOSTA_MS && d.respondeA
    }
    let exec: string | false | null = false
    if (orientacao) {
      const meso = await ciclo()
      if (meso === null) return semResposta()
      if (meso === 'inexistente' || meso === 'malformado' || meso.alunoId !== d.alunoId) return json({ erro: 'ciclo sem data válida' }, 422)
      if (meso.fim <= Date.now()) return json({ erro: 'ciclo encerrado' }, 409)
      exec = await aceita()
      if (exec === null) return semResposta()
    }
    // true = recusa definitiva: o Firestore recusou e a leitura seguinte mostra que nada foi gravado.
    // Cada tentativa tem a sua transação (um rollback depois a invalida) e vale sobre a versão lida do registro.
    const tentar = async (execId: string | null) => {
      const autor = orientacao ? tecnico : token
      const transacao = await iniciarTransacao(projeto, autor, fetch, appCheck)
      if (!transacao) return false
      const marca = await arquivo.comecarPublicacao(Date.now(), transacao)
      if (marca === null) return false
      const original = execId ? midia(projeto, execId) : null
      const marcaExec = original ? await original.aguardarResposta(Date.now(), transacao) : null
      if (marcaExec === 'cheio') {
        await arquivo.desistir(marca) // nada foi enviado
        return false
      }
      if ((await publicarOrientacao(projeto, mid, execId, autor, fetch, appCheck, { transacao, versao: d!.versao! })) !== 'recusado') return false
      const depois = await ler()
      if (depois?.status !== 'enviando') return false
      d = depois
      await arquivo.desistir(marca)
      if (original && marcaExec !== null) await original.desistir(marcaExec)
      return true
    }
    // Recusada com vínculo: só sai sem ele se outra resposta já ocupou o lugar (ou o corte passou). Contenção: repetir.
    if ((await tentar(exec || null)) && exec) {
      if ((await aceita()) !== false) return semResposta()
      await tentar(null)
    }
  }

  const f = await ler()
  if (f?.status !== 'pronto') return semResposta()
  let fim: number | undefined
  let editadoEm: number | undefined
  if (orientacao && !(await arquivo.meta())?.completo) {
    const meso = await ciclo()
    if (meso === null || meso === 'malformado' || (meso !== 'inexistente' && meso.alunoId !== f.alunoId)) return semResposta()
    if (meso === 'inexistente') fim = editadoEm = Date.now()
    else ({ fim, editadoEm } = meso)
  }
  if ((await arquivo.confirmar(f.prontoEm!, fim, orientacao ? f.mesoId : undefined, editadoEm)) !== 'ok') return semResposta()
  if ((await arquivo.meta())?.quarentena) return semResposta() // só a conferência do alarme tira da quarentena
  if (!orientacao && f.primeiraRespostaEm !== undefined) await arquivo.responder(f.primeiraRespostaEm) // respondido antes de confirmar
  let vinculada = false
  if (orientacao && f.respondeA) {
    const x = await oficial(f.respondeA)
    if (x === null) return semResposta()
    if (x !== 'inexistente' && x.primeiraRespostaId === mid) {
      vinculada = true
      await midia(projeto, f.respondeA).responder(x.primeiraRespostaEm!) // arquivo já removido: o histórico vale
    }
  }
  await avisarPublicado(projeto, mid, uid, inst)
  return json({ ok: true, ...(orientacao && f.respondeA ? { vinculada } : {}) })
}

async function atenderMidia(req: Request, env: Env, pathname: string, token: string | undefined, agora: number, appCheck: string | undefined, json: Json, lerJson: LerJson, instancias: Inst): Promise<Response> {
  const { aluno, midia } = instancias
  const chave = () => env.MIDIA.get(env.MIDIA.idFromName('__chave'))
  const url = new URL(req.url)

  // <video src>: link assinado e curto, sem token (o player não manda cabeçalho). Suporta Range (avançar/voltar).
  if (req.method === 'GET' && pathname === '/midia/ver') {
    const q = url.searchParams
    let projeto: Projeto | null
    try {
      projeto = await chave().conferirLink(q.get('p'), q.get('id'), q.get('exp'), q.get('sig'), Date.now())
    } catch {
      return new Response('vídeo indisponível', { status: 503, headers: { 'Cache-Control': 'no-store' } })
    }
    if (!projeto) return new Response('link expirado', { status: 403, headers: { 'Cache-Control': 'no-store' } })
    const inst = midia(projeto, q.get('id')!)
    const m = await inst.meta()
    // Vencido não toca, mesmo com link válido e a limpeza atrasada.
    if (!m?.completo || m.apagando || m.quarentena || Date.now() >= prazoDe(m)) return new Response('vídeo indisponível', { status: 404, headers: { 'Cache-Control': 'no-store' } })
    const f = faixa(req.headers.get('Range'), m.bytes)
    if (f === 'invalida') return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${m.bytes}` } })
    const r = limitarFaixa(f ?? { inicio: 0, fim: m.bytes - 1 })
    const corpo = await inst.ler(r.inicio, r.fim, Date.now())
    if (!corpo) return new Response('vídeo indisponível', { status: 404, headers: { 'Cache-Control': 'no-store' } })
    const parcial = !!f || r.fim < m.bytes - 1
    return new Response(corpo, {
      status: parcial ? 206 : 200,
      headers: {
        'Content-Type': m.mime,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(corpo.byteLength),
        ...(parcial ? { 'Content-Range': `bytes ${r.inicio}-${r.fim}/${m.bytes}` } : {}),
        'Cache-Control': 'private, no-store',
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  }

  const id = token ? await verificarIdToken(token, (kid) => chaveDoGoogle(kid), agora) : null
  if (!token || !id || !uidOk(id.uid)) return json({ erro: 'não autorizado' }, 401)
  const { uid, projeto } = id
  const meu = aluno(projeto, uid)

  // Parte n do arquivo (corpo binário de até 1 MiB). Só o autor; tamanho exato conferido na instância.
  if (req.method === 'PUT' && pathname === '/midia/parte') {
    const mid = url.searchParams.get('id')
    const n = Number(url.searchParams.get('n'))
    if (!idOk(mid) || !Number.isInteger(n)) return json({ erro: 'pedido inválido' }, 400)
    if (!(await meu.passar('midia-parte', 120, 60_000))) return json({ erro: 'muitos pedidos' }, 429, { 'Retry-After': '60' })
    if (Number(req.headers.get('Content-Length') ?? 0) > PARTE) return json({ erro: 'parte grande demais' }, 413)
    const b = await lerCorpoBinario(req, PARTE)
    if (b.status) return json({ erro: b.status === 413 ? 'parte grande demais' : 'pedido inválido' }, b.status)
    const s = await midia(projeto, mid).parte(uid, n, b.dados)
    return s === 200 ? json({ ok: true }) : json({ erro: 'parte recusada' }, s)
  }

  if (req.method !== 'POST') return json({ erro: 'não encontrado' }, 404)
  const j = await lerJson(1024)
  if (j instanceof Response) return j
  const corpo = j.corpo as { id?: unknown } | null

  if (pathname === '/midia/iniciar') {
    const v = validarInicio(corpo)
    if (!v) return json({ erro: 'pedido inválido' }, 400)
    if (!(await meu.passar('midia', 20, DEZ_MIN))) return json({ erro: 'muitos envios' }, 429, { 'Retry-After': '600' })
    // O documento midias/{id} já foi criado pelo app (as regras conferiram quem pode); aqui só confere que é dele.
    const d = await lerMidia(projeto, v.id, token, fetch, appCheck)
    if (d === null) return json({ erro: 'não foi possível verificar o vídeo' }, 503)
    // 'pronto' também passa: a confirmação pode ter caído depois de o Firestore gravar, e o app repete sem reenviar.
    if (!d || d.autor !== uid || (d.status !== 'enviando' && d.status !== 'pronto') || d.bytes !== v.bytes) return json({ erro: 'sem permissão' }, 403)
    const r = await midia(projeto, v.id).iniciar({ projeto, id: v.id, autor: uid, alunoId: d.alunoId, tipo: d.tipo, bytes: v.bytes, mime: v.mime }, d.status === 'pronto')
    if (r === 'conflito') return json({ erro: 'vídeo já enviado' }, 409)
    if (r === 'cheio') return json({ erro: 'espaço de vídeos cheio' }, 507)
    await aluno(projeto, d.alunoId).anotarMidia(v.id)
    return json({ ok: true, faltam: r.faltam })
  }

  if (!idOk(corpo?.id)) return json({ erro: 'pedido inválido' }, 400)
  const mid = corpo.id

  // Todas as partes chegaram: marca "pronto" no Firestore (token do autor) e avisa uma vez só.
  if (pathname === '/midia/concluir') {
    const inst = midia(projeto, mid)
    const tipo = env.TECNICO_EMULADOR === '1' ? (await inst.meta())?.tipo : undefined
    if (tipo) {
      if (tipo === 'orientacao' && !(await verificarIdToken(token, (kid) => chaveDoGoogle(kid), agora, true))) return json({ erro: 'Entre novamente com a verificação em 2 etapas.' }, 403)
      return publicarPeloWorker(projeto, mid, uid, token, appCheck, json, instancias)
    }
    const r = await inst.concluir(uid, Date.now())
    if (r === 'faltam') return json({ erro: 'faltam partes' }, 409)
    if (r !== 'ok') return json({ erro: 'sem permissão' }, r)
    // Repetir é seguro: se já está 'pronto' (a resposta anterior se perdeu), as regras recusam a escrita e a leitura confirma.
    const em = (await marcarPronto(projeto, mid, token, fetch, appCheck)) ?? (await jaPronto(projeto, mid, token, appCheck))
    if (em === false) return json({ erro: 'não foi possível confirmar o vídeo' }, 503)
    await inst.confirmar(em)
    await avisarPublicado(projeto, mid, uid, instancias)
    return json({ ok: true })
  }

  // Link curto para tocar. As regras do Firestore decidem: o aluno dono ou um coach da marca conseguem ler o documento.
  if (pathname === '/midia/link') {
    if (!(await meu.passar('midia-link', 60, 60_000))) return json({ erro: 'muitos pedidos' }, 429, { 'Retry-After': '60' })
    const d = await lerMidia(projeto, mid, token, fetch, appCheck)
    if (d === null) return json({ erro: 'não foi possível verificar o vídeo' }, 503)
    if (!d) return json({ erro: 'sem permissão' }, 403)
    const inst = midia(projeto, mid)
    let m = await inst.meta()
    if (d.status !== 'pronto' || !m?.completo) return json({ erro: 'vídeo indisponível' }, 404)
    // Identidade técnica (só emulador): o prazo acompanha o que o Firestore diz agora.
    if (env.TECNICO_EMULADOR === '1') {
      // Em quarentena só a conferência do alarme libera.
      if (m.quarentena) return json({ erro: 'não foi possível verificar o vídeo' }, 503)
      // O prazo sai da leitura oficial; o token de quem chama só decidiu quem pode.
      const o = await midiaOficial(projeto, mid, tokenTecnicoEmulador(projeto, agora), fetch, appCheck)
      if (o === 'inexistente') return json({ erro: 'vídeo indisponível' }, 404)
      if (!o || o.status !== 'pronto' || o.tipo !== m.tipo || o.autor !== m.autor || o.bytes !== m.bytes) return json({ erro: 'não foi possível verificar o vídeo' }, 503)
      if (o.primeiraRespostaEm !== undefined) await inst.responder(o.primeiraRespostaEm)
      if (m.fimCiclo !== undefined && m.mesoId) {
        // Com a identidade técnica: o aluno recebe 403 (ambíguo) num meso apagado. Quem pode tocar já foi decidido acima.
        const meso = await mesoOficial(projeto, m.mesoId, tokenTecnicoEmulador(projeto, agora), fetch, appCheck)
        // Ciclo incerto: não dá para saber se ainda vale. Não serve (e nada é cortado).
        if (meso === null || meso === 'malformado' || (meso !== 'inexistente' && meso.alunoId !== o.alunoId)) return json({ erro: 'não foi possível verificar o vídeo' }, 503)
        if (meso === 'inexistente') await inst.ajustarCiclo(null, Date.now(), Date.now())
        else await inst.ajustarCiclo(meso.fim, meso.editadoEm, Date.now())
      }
      m = await inst.meta()
    }
    const prazo = m && !m.apagando ? prazoDe(m) : 0
    if (Date.now() >= prazo) return json({ erro: 'vídeo indisponível' }, 404)
    const exp = Math.min(Date.now() + LINK_MS, prazo)
    // Falha ao assinar responde com CORS (sem isso o app vê só "falha de rede"); nada interno sai nem vai para log.
    let sig: string
    try {
      sig = await chave().assinarLink(projeto, mid, exp)
    } catch {
      return json({ erro: 'não foi possível abrir o vídeo agora' }, 503)
    }
    const ver = new URL('/midia/ver', req.url)
    ver.search = new URLSearchParams({ p: projeto, id: mid, exp: String(exp), sig }).toString()
    return json({ url: ver.toString(), expira: exp })
  }

  // Apagar o arquivo: o autor (cancelar envio) ou um coach. O app apaga o documento depois (regras).
  if (pathname === '/midia/apagar') {
    const d = await lerMidia(projeto, mid, token, fetch, appCheck)
    if (d === null) return json({ erro: 'não foi possível verificar o vídeo' }, 503)
    const pode = d ? podeApagar(d, uid, d.autor !== uid && (await ehCoach(projeto, uid, token, fetch, appCheck))) : 403
    if (pode !== 200) return json({ erro: pode === 409 ? 'vídeo já enviado' : 'sem permissão' }, pode)
    if (d && d.autor === uid) {
      const r = await midia(projeto, mid).cancelar(uid)
      if (r === 'publicando') return json({ erro: 'publicação em andamento' }, 409)
      if (r !== 'ok') return json({ erro: r === 'completo' ? 'vídeo já enviado' : 'sem permissão' }, r === 'completo' ? 409 : r)
    } else if ((await midia(projeto, mid).remover()) !== 'ok') return json({ erro: 'publicação em andamento' }, 409)
    return json({ ok: true })
  }

  return json({ erro: 'não encontrado' }, 404)
}
