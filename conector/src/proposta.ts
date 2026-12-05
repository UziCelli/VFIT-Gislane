import { DurableObject } from 'cloudflare:workers'
import { z } from 'zod'
import { proximoMesoId } from '../../src/lib/proximoMesoId'
import { ErroConector, ErroPrescricaoRecusada, Firestore } from './firestore'
import { salvarPrescricao, type PropostaPrescricao } from './prescricao'

const VALIDADE_MS = 24 * 60 * 60 * 1000
const RETENCAO_MS = 24 * 60 * 60 * 1000
const VALIDADE_AJUSTES_MS = 72 * 60 * 60 * 1000
// Pedido de ajustes do coach: texto geral e/ou comentários por exercício.
export const respostaSchema = z.object({ geral: z.string().trim().max(1000), porExercicio: z.array(z.object({ slotId: z.string().min(1).max(128), nome: z.string().trim().min(1).max(120), texto: z.string().trim().min(1).max(300) })).max(30) }).refine((r) => r.geral !== '' || r.porExercicio.length > 0, 'Escreva um pedido de ajuste.')
export type RespostaCoach = z.infer<typeof respostaSchema> & { em: string }
export type ResultadoProposta = { status: 'proposta'; proposta: PropostaPrescricao } | { status: 'expirada' } | { status: 'resultado_pendente' } | { status: 'recusada'; mensagem: string } | { status: 'salva'; resultado: { mesoId: string } } | { status: 'ajustes_pedidos'; proposta: PropostaPrescricao; resposta: RespostaCoach } | { status: 'substituida'; por: string }
type Registro = { id: string; uid: string; expira: number; resultado: ResultadoProposta; tentativa?: PropostaPrescricao; tentativaEm?: number; reservada?: { proposta: PropostaPrescricao; resposta: RespostaCoach } }
// Resumo curto de cada proposta do coach (nunca o treino inteiro), para o app listar o que aguarda.
export type ItemIndice = { id: string; nome: string; alunoNome: string; acao: string; resumo: string; expira: number }
export const MENSAGEM_DESCARTADA = 'Descartada pelo coach no app.'
const LIMITE_INDICE = 20
// Sem comprovante depois deste prazo, o commit perdido não existe mais: a proposta não foi salva.
const PRAZO_COMPROVANTE_MS = 10 * 60 * 1000

// Uma instância por proposta. Credenciais do navegador só vivem durante confirmar.
export class PropostaTreino extends DurableObject {
  async saude() { await this.ctx.storage.get('registro'); return { armazenamento: 'disponivel' as const } }
  private fila: Promise<void> = Promise.resolve()
  private serializar<T>(acao: () => Promise<T>): Promise<T> {
    const resultado = this.fila.then(acao)
    this.fila = resultado.then(() => undefined, () => undefined)
    return resultado
  }

  async guardar(id: string, uid: string, proposta: PropostaPrescricao, agora: number): Promise<number> {
    if (new TextEncoder().encode(JSON.stringify(proposta)).byteLength > 1_800_000) throw new ErroConector('A proposta excede o limite seguro de armazenamento. Prepare um próximo ciclo.', 'TAMANHO', 'armazenamento', false)
    return this.serializar(async () => {
      await this.ctx.storage.transaction(async (tx) => {
        if (await tx.get('registro')) throw new Error('Proposta já existe.')
        await tx.put('registro', { id, uid, expira: agora + VALIDADE_MS, resultado: { status: 'proposta', proposta } } satisfies Registro)
        await tx.setAlarm(agora + VALIDADE_MS)
      })
      return agora + VALIDADE_MS
    })
  }

  // Instância "__indice:<uid>" (outro nome, mesma classe): só guarda o resumo das propostas deste coach.
  async indexar(uid: string, item: ItemIndice, agora: number): Promise<void> {
    await this.serializar(async () => {
      const atual = await this.ctx.storage.get<{ uid: string; itens: ItemIndice[] }>('indice')
      const itens = atual?.uid === uid ? atual.itens : []
      const novos = [item, ...itens.filter((i) => i.id !== item.id && i.expira + RETENCAO_MS > agora)].slice(0, LIMITE_INDICE)
      await this.ctx.storage.transaction(async (tx) => {
        await tx.put('indice', { uid, itens: novos })
        // Limpeza própria: sem isso, nome do aluno e resumo ficariam guardados se o coach parasse de usar o conector.
        await tx.setAlarm(Math.min(...novos.map((i) => i.expira)) + RETENCAO_MS)
      })
    })
  }

  async indice(uid: string): Promise<ItemIndice[]> {
    return this.serializar(async () => {
      const atual = await this.ctx.storage.get<{ uid: string; itens: ItemIndice[] }>('indice')
      return atual?.uid === uid ? atual.itens : []
    })
  }

  async tirarDoIndice(uid: string, ids: string[]): Promise<void> {
    await this.serializar(async () => {
      const atual = await this.ctx.storage.get<{ uid: string; itens: ItemIndice[] }>('indice')
      if (atual?.uid === uid) await this.ctx.storage.put('indice', { uid, itens: atual.itens.filter((i) => !ids.includes(i.id)) })
    })
  }

  private async registro(uid: string, agora: number): Promise<Registro | null> {
    const registro = await this.ctx.storage.get<Registro>('registro')
    if (!registro || registro.uid !== uid) return null
    if ((registro.resultado.status === 'proposta' || registro.resultado.status === 'ajustes_pedidos') && agora >= registro.expira) {
      registro.resultado = { status: 'expirada' }
      await this.ctx.storage.transaction(async (tx) => {
        await tx.put('registro', registro)
        await tx.setAlarm(agora + RETENCAO_MS)
      })
    }
    return registro
  }

  private persistir(registro: Registro, agora: number) {
    return this.ctx.storage.transaction(async (tx) => {
      await tx.put('registro', registro)
      await tx.setAlarm(agora + RETENCAO_MS)
    })
  }

  // Leitura bem-sucedida sem comprovante: passado o prazo, o commit perdido não vai mais aparecer.
  private async semComprovante(registro: Registro, ausente: boolean, agora: number): Promise<ResultadoProposta> {
    if (!ausente || agora - (registro.tentativaEm ?? agora) < PRAZO_COMPROVANTE_MS) return registro.resultado
    registro.resultado = { status: 'recusada', mensagem: 'Não encontrei o treino salvo. Confira no app e prepare uma nova proposta se necessário.' }
    delete registro.tentativa
    await this.persistir(registro, agora)
    return registro.resultado
  }

  async ler(uid: string, _agora: number): Promise<ResultadoProposta | null> {
    return this.serializar(async () => (await this.registro(uid, Date.now()))?.resultado ?? null)
  }

  async consultar(uid: string, idToken: string, projeto: string, appCheck: string | undefined, agora: number): Promise<ResultadoProposta | null> {
    return this.confirmar(uid, idToken, projeto, appCheck, agora, true)
  }

  async confirmar(uid: string, idToken: string, projeto: string, appCheck: string | undefined, _agora: number, somenteConsulta = false): Promise<ResultadoProposta | null> {
    return this.serializar(async () => {
      const agora = Date.now()
      const registro = await this.registro(uid, agora)
      if (!registro) return null
      if (somenteConsulta && registro.resultado.status === 'proposta') return registro.resultado
      if (registro.resultado.status === 'salva' || registro.resultado.status === 'expirada' || registro.resultado.status === 'recusada' || registro.resultado.status === 'ajustes_pedidos' || registro.resultado.status === 'substituida') return registro.resultado
      const fs = new Firestore(projeto, idToken, fetch, appCheck)
      if (registro.resultado.status === 'resultado_pendente') {
        // Depois de uma resposta perdida só consultamos o marcador, nunca repetimos a escrita.
        const proposta = registro.tentativa
        if (!proposta) return registro.resultado
        const mesoId = proposta.mesoId ?? (proposta.acao === 'proximo' && proposta.origem ? await proximoMesoId(proposta.origem.id) : `mcp_${registro.id}`)
        try {
          // Recibo independente do mesociclo: outra edição pode substituir mcpOperacao.
          if (proposta.condicoes) {
            const recibo = await fs.doc(`mcpOperacoes/${registro.id}`)
            if (recibo?.dados.uid !== uid || recibo.dados.mesoId !== mesoId) return await this.semComprovante(registro, !recibo, agora)
          } else {
            const doc = await fs.doc(`mesos/${mesoId}`)
            if (doc?.dados.mcpOperacao !== registro.id) return await this.semComprovante(registro, !doc, agora)
          }
        } catch { return registro.resultado }
        registro.resultado = { status: 'salva', resultado: { mesoId } }
      } else {
        const proposta = registro.resultado.proposta
        let commitIniciado = false
        try {
          // Só depois da última leitura, e imediatamente antes do commit, a intenção vira "pendente" (resposta perdida é ambígua).
          const resultado = await salvarPrescricao(fs, proposta, registro.id, agora, uid, async () => {
            registro.tentativa = proposta
            registro.tentativaEm = agora
            registro.resultado = { status: 'resultado_pendente' }
            commitIniciado = true
            await this.persistir(registro, agora)
          })
          registro.resultado = { status: 'salva', resultado }
        } catch (erro) {
          if (commitIniciado) {
            // O commit começou: só uma recusa explícita do servidor prova que nada foi gravado.
            if (!(erro instanceof ErroPrescricaoRecusada)) return registro.resultado
            registro.resultado = { status: 'recusada', mensagem: erro.codigo === 'GRAVACAO_RECUSADA' ? 'O treino não foi salvo porque mudou. Prepare uma nova proposta.' : erro.message }
          } else if (erro instanceof ErroPrescricaoRecusada) {
            registro.resultado = { status: 'recusada', mensagem: erro.message }
          } else {
            // Falha antes do commit: nada foi gravado e a proposta continua válida para tentar de novo.
            throw erro instanceof ErroConector ? erro : new ErroConector('Não consegui salvar agora. Nada foi alterado; tente de novo.', 'TEMPORARIO', 'confirmacao', true)
          }
        }
      }
      delete registro.tentativa
      await this.ctx.storage.transaction(async (tx) => {
        await tx.put('registro', registro)
        await tx.setAlarm(agora + RETENCAO_MS)
      })
      return registro.resultado
    })
  }

  // Só proposta ainda não enviada ao Firestore pode ser descartada; resultado_pendente pode já ter sido salvo.
  async descartar(uid: string, _agora: number): Promise<ResultadoProposta | null> {
    return this.serializar(async () => {
      const agora = Date.now()
      const registro = await this.registro(uid, agora)
      if (!registro) return null
      if ((registro.resultado.status !== 'proposta' && registro.resultado.status !== 'ajustes_pedidos') || registro.tentativa) return registro.resultado
      registro.resultado = { status: 'recusada', mensagem: MENSAGEM_DESCARTADA }
      await this.persistir(registro, agora)
      return registro.resultado
    })
  }

  // O coach pede ajustes: a proposta fica à espera da nova versão do agente (prazo renovado para 72 h).
  async responder(uid: string, resposta: z.infer<typeof respostaSchema>): Promise<ResultadoProposta | null> {
    return this.serializar(async () => {
      const agora = Date.now()
      const registro = await this.registro(uid, agora)
      if (!registro) return null
      if (registro.resultado.status !== 'proposta' || registro.tentativa) return registro.resultado
      registro.expira = agora + VALIDADE_AJUSTES_MS
      registro.resultado = { status: 'ajustes_pedidos', proposta: registro.resultado.proposta, resposta: { ...resposta, em: new Date(agora).toISOString() } }
      await this.ctx.storage.transaction(async (tx) => {
        await tx.put('registro', registro)
        await tx.setAlarm(registro.expira)
      })
      return registro.resultado
    })
  }

  // Reserva atômica para a nova versão `por`: só de proposta em ajustes_pedidos, do mesmo aluno e da mesma ação.
  // Devolve a versão da nova (anterior + 1); a anterior vira `substituida`. Uma segunda reserva é recusada.
  async reservarResposta(uid: string, alunoId: string, acao: string, por: string): Promise<{ ok: true; versao: number } | { ok: false; erro: string }> {
    return this.serializar(async () => {
      const agora = Date.now()
      const registro = await this.registro(uid, agora)
      const r = registro?.resultado
      if (!registro || r?.status !== 'ajustes_pedidos') return { ok: false as const, erro: 'A proposta indicada em respondeA não aguarda ajustes (ou venceu, ou já foi respondida). Chame respostas_do_coach.' }
      if (r.proposta.alunoId !== alunoId || r.proposta.acao !== acao) return { ok: false as const, erro: 'respondeA é de outro aluno ou de outra ação.' }
      registro.reservada = { proposta: r.proposta, resposta: r.resposta }
      registro.resultado = { status: 'substituida', por }
      await this.persistir(registro, agora)
      return { ok: true as const, versao: (r.proposta.versao ?? 1) + 1 }
    })
  }

  // Se a nova proposta não foi gravada, a anterior volta a aguardar ajustes (só se a reserva ainda é desta `por`).
  async desfazerReserva(uid: string, por: string): Promise<void> {
    await this.serializar(async () => {
      const agora = Date.now()
      const registro = await this.registro(uid, agora)
      if (!registro?.reservada || registro.resultado.status !== 'substituida' || registro.resultado.por !== por) return
      registro.resultado = { status: 'ajustes_pedidos', ...registro.reservada }
      delete registro.reservada
      await this.ctx.storage.transaction(async (tx) => {
        await tx.put('registro', registro)
        await tx.setAlarm(Math.max(registro.expira, agora + 1000))
      })
    })
  }

  async alarm(): Promise<void> {
    await this.serializar(async () => {
      const registro = await this.ctx.storage.get<Registro>('registro')
      if (!registro) {
        // Instância de índice do coach: apaga os resumos vencidos há mais de 24 h e reagenda para o próximo.
        const atual = await this.ctx.storage.get<{ uid: string; itens: ItemIndice[] }>('indice')
        if (!atual) return
        const agora = Date.now()
        const itens = atual.itens.filter((i) => i.expira + RETENCAO_MS > agora)
        if (!itens.length) { await this.ctx.storage.deleteAll(); return }
        await this.ctx.storage.transaction(async (tx) => {
          await tx.put('indice', { uid: atual.uid, itens })
          await tx.setAlarm(Math.min(...itens.map((i) => i.expira)) + RETENCAO_MS)
        })
        return
      }
      if (registro.resultado.status === 'proposta' || registro.resultado.status === 'ajustes_pedidos') {
        registro.resultado = { status: 'expirada' }
        await this.ctx.storage.transaction(async (tx) => {
          await tx.put('registro', registro)
          await tx.setAlarm(Date.now() + RETENCAO_MS)
        })
      } else await this.ctx.storage.deleteAll()
    })
  }
}
