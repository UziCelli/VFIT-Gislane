// Gravações no Firestore. Offline, a promessa só resolve quando o servidor confirma:
// a tela não deve esperar (await) para mostrar o valor — o cache local já tem.
import {
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getMultiFactorResolver,
  multiFactor,
  reauthenticateWithCredential,
  updatePassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  TotpMultiFactorGenerator,
  type MultiFactorResolver,
  type TotpSecret,
  verifyBeforeUpdateEmail,
  verifyPasswordResetCode,
  sendEmailVerification,
} from 'firebase/auth'
import { FirebaseError } from 'firebase/app'
import { registrarErro } from './log'
import type { AparelhoNaGravacao } from './gravacaoMaquina'
import { idAgendamento, mesDe, type Agendamento } from './avaliacaoAgenda'
import { idDaTroca, idDesmarcacao, type Desmarcacao, type TipoDesmarcacao } from './reposicoes'
import { idRemarcacao, mesmoHorario, ordenarHorarios, semanaDe, type Horario } from './aulas'
import { acompanharSeries, chavesDeSeries } from './seriesPendentes'
import { arrayRemove, arrayUnion,
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  FieldPath,
  getDoc,
  getDocFromServer,
  increment,
  getDocs,
  getDocsFromServer,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
} from 'firebase/firestore'
import type { FocoCarga } from './focoCarga'
import { continuarDoPico, type DicaCarga, type Meso, type SessaoEditada } from '../engine'
import { temAulas, type DadosPlano, type TipoPlano } from './planos'
import { DIAS_COROA, fimDoDiaSaoPaulo, hojeMaisDias, proximoVencimento, type Usuario } from './acesso'
import { CHAVE_RASCUNHO, parqGrave, VERSAO_ANAMNESE, type Respostas } from './anamnese'
import { anamneseDemoId, demoAteDe, mesoDemoId, promoAberta, type PromoDemo } from './demo'
import { arquivadosVencidos } from './alertas'
import { paraDoc, somarDias, type AvaliacaoForm } from './avaliacao'
import { idCardio, type TipoCardio } from './cardio'
import type { NovoFeedback } from './feedback'
import type { NovoReport } from './reports'
import { caminhosParaCancelar, docParaMeso, docParaMesoSeguro, mesoParaDoc, registroId, type MesoDoc, type RegistroDoc, type RegistroGravado } from './conversores'
import { contextoDoMeso, protegerPassado, type Protecao } from '../features/coach/meso/protegerPassado'
import { auth, authCadastro, db, apagarCacheAoSair, concluirSaida, reabrirAposFalha } from './firebase'
import { esquecerEtapa } from './etapaSalva'
import { descartarEnviosAoSair, enviosNoAparelho } from './envioVideo'
import { sincronizarAntesDeSair } from './saidaSegura'
import type { Importado } from './planilha'
import { inicioJanela } from './resumo'
import { fimISO } from './relatorio'
import { inicioDoProximo } from './fimMeso'
import { proximoMesoId } from './proximoMesoId'
import { VERSAO_PRIVACIDADE } from './privacidade'
import { problemaSenha } from './senha'
import { deDoc as deDocMaquina, novaRef, type DocMaquina } from './maquinas'
import { LIMITES_ACADEMIA, planoDeMaquinas, vinculosAluno } from './academias'
import { avisarCoach, avisarPagamentoConfirmado, desinscreverAvisos } from './push'
import { totalLados } from './lados'
import marca from '@marca/marca.json'

// ---------- coach ----------

export const definirAcesso = (uid: string, a: { status: Usuario['status']; pagoAte?: string /* YYYY-MM-DD */ }) =>
  updateDoc(doc(db, 'usuarios', uid), {
    status: a.status,
    ...(a.pagoAte && { pagoAte: Timestamp.fromDate(fimDoDiaSaoPaulo(a.pagoAte)), pagamentoInformadoEm: deleteField() }), // liberar/renovar também encerra o "Já paguei"
  })

// Pix simples: o coach define a mensalidade; o aluno toca "Já paguei"; o coach confirma (+1 mês).
// Sempre campo a campo (updateDoc), nunca o documento inteiro.
export const salvarMensalidade = (uid: string, valor: number | null) =>
  updateDoc(doc(db, 'usuarios', uid), { mensalidade: valor === null ? deleteField() : valor })

// ---------- planos (fase 2) ----------
// planos/{id}: o coach cria e edita; ninguém apaga (desativar = ativo:false). A cobrança segue pelo Pix (mensalidade do perfil).
// Só os campos do tipo; na edição (`apagarSobras`), os que o tipo não usa saem do documento (a regra fecha os campos por tipo).
function dadosDoPlano(d: DadosPlano, apagarSobras = false) {
  const tipo = d.tipo ?? 'mensal'
  const sobra = apagarSobras ? deleteField() : undefined
  const r: Record<string, unknown> = { nome: d.nome.trim(), tipo }
  const aulas = temAulas(tipo)
  if (aulas) Object.assign(r, { aulasSemana: d.aulasSemana, remarcacoesSemana: d.remarcacoesSemana, reposicoesMes: d.reposicoesMes ?? 0 })
  else if (sobra) Object.assign(r, { aulasSemana: sobra, remarcacoesSemana: sobra, reposicoesMes: sobra })
  if (tipo === 'pacote') r.aulasPacote = d.aulasPacote
  else if (sobra) r.aulasPacote = sobra
  if (tipo !== 'online') r.avaliacoesMes = d.avaliacoesMes ?? 0
  else if (sobra) r.avaliacoesMes = sobra
  return r
}

export const criarPlano = (d: DadosPlano) => addDoc(collection(db, 'planos'), { ...dadosDoPlano(d), ativo: true, criadoEm: serverTimestamp() })

// O preço não fica no plano (decisão do dono, 02/12/2026): cada aluno tem a própria mensalidade no perfil. Plano antigo mantém o `valor` que já tinha.
export const editarPlano = (id: string, d: DadosPlano) => updateDoc(doc(db, 'planos', id), dadosDoPlano(d, true))

export const ativarPlano = (id: string, ativo: boolean) => updateDoc(doc(db, 'planos', id), { ativo })

// Atribui o plano (a mensalidade do aluno não muda: o preço é definido por aluno). Pacote começa agora (pacoteDesde = instante atual, 0 aulas feitas);
// outro tipo apaga os dois campos de um pacote anterior. O instante vem do relógio do app: a mesma hora serve para contar as aulas.
export const atribuirPlano = (uid: string, plano: { id: string; tipo?: TipoPlano }) =>
  updateDoc(doc(db, 'usuarios', uid), {
    planoId: plano.id,
    pacoteDesde: plano.tipo === 'pacote' ? Timestamp.now() : deleteField(),
    pacoteFeitas: plano.tipo === 'pacote' ? 0 : deleteField(),
  })

// Renova o pacote: conta de novo a partir de agora (a aula de hoje que já começou não entra; a de mais tarde entra).
export const renovarPacote = (uid: string) => updateDoc(doc(db, 'usuarios', uid), { pacoteDesde: Timestamp.now(), pacoteFeitas: 0 })

// Tira o plano (e o pacote) e mantém a mensalidade como está.
export const tirarPlano = (uid: string) => updateDoc(doc(db, 'usuarios', uid), { planoId: deleteField(), pacoteDesde: deleteField(), pacoteFeitas: deleteField() })

// ---------- agenda das aulas (fase 3) ----------
// config/horarios: horários em que o coach atende. agenda/{alunoId}: horários fixos do aluno. Só o coach grava (regras).
export const salvarHorariosLivres = (livres: Horario[], duracaoMin: number) =>
  setDoc(doc(db, 'config', 'horarios'), { livres: ordenarHorarios(livres).map((h) => ({ dia: h.dia, hora: h.hora })), duracaoMin })

// Grava os fixos e apaga, no mesmo lote, as remarcações que deixaram de valer (o coach pode apagar qualquer uma).
// `pacote` (aluno com pacote em andamento): no mesmo lote o perfil guarda as aulas já feitas (contadas com os fixos antigos,
// feitasDoPacote) e recomeça a contagem em `desde`, então os fixos novos valem só dali em diante.
export function salvarFixos(alunoId: string, fixos: Horario[], apagarRemarcacoes: string[] = [], pacote?: { feitas: number; desde: number }, juntos: Horario[] = []) {
  const lote = writeBatch(db)
  if (pacote) lote.update(doc(db, 'usuarios', alunoId), { pacoteFeitas: pacote.feitas, pacoteDesde: Timestamp.fromMillis(pacote.desde) })
  const limpa = (l: Horario[]) => ordenarHorarios(l).map((h) => ({ dia: h.dia, hora: h.hora }))
  lote.set(doc(db, 'agenda', alunoId), { fixos: limpa(fixos), juntos: limpa(juntos.filter((j) => fixos.some((f) => mesmoHorario(f, j)))), atualizadoEm: serverTimestamp() })
  for (const id of apagarRemarcacoes) lote.delete(doc(db, 'remarcacoes', id))
  return lote.commit()
}

// config/ocupacao: contagem de alunos por instante (sem nomes). O coach regrava o doc inteiro; o aluno só soma/subtrai 1 do próprio
// instante (increment). Falha do aluno nunca desfaz a marcação: só registra o erro; a coach recalcula tudo depois.
export const salvarOcupacao = (contagem: Record<string, number>, ate: number) =>
  setDoc(doc(db, 'config', 'ocupacao'), { ocupados: contagem, ate: Timestamp.fromMillis(ate), atualizadoEm: serverTimestamp() })
const mexerOcupacao = (t: number, n: number) =>
  updateDoc(doc(db, 'config', 'ocupacao'), new FieldPath('ocupados', String(t)), increment(n)).catch((e) => registrarErro('gravacao', `ocupacao: ${e?.code ?? e}`, e))
export const acrescentarOcupacao = (t: number) => mexerOcupacao(t, 1)
export const liberarOcupacao = (t: number) => mexerOcupacao(t, -1)

// Remarcação pontual de uma aula, criada pelo próprio aluno. O id `{uid}_{semana}_{n}` limita a quantidade por semana (regras);
// `n` vem de primeiroNLivre. `deEm` e `paraEm` em ms. Depois de gravar, avisa o coach.
export async function criarRemarcacao(uid: string, n: number, deEm: number, paraEm: number) {
  const semana = semanaDe(deEm)
  await setDoc(doc(db, 'remarcacoes', idRemarcacao(uid, semana, n)), {
    alunoId: uid,
    deEm: Timestamp.fromMillis(deEm),
    paraEm: Timestamp.fromMillis(paraEm),
    semana,
    criadaEm: serverTimestamp(),
  })
  void acrescentarOcupacao(paraEm)
  void liberarOcupacao(deEm)
  avisarCoach('remarcou')
}

// Coach remarca a aula de um aluno (fase 7): `n` da faixa do coach (nLivreCoach, 5..9: não gasta a cota do aluno), sem 24 h nem livres.
// Apaga no mesmo lote a remarcação anterior da mesma aula (`anteriorId`, do aluno ou do coach); `deEm` = o horário fixo original. Sem push.
// config/ocupacao: a regra não deixa o coach somar ±1 (ele regrava o doc inteiro), e a Agenda do coach já recalcula (useSincronizarOcupacao).
export function criarRemarcacaoCoach(alunoId: string, n: number, deEm: number, paraEm: number, anteriorId?: string) {
  const semana = semanaDe(deEm)
  const lote = writeBatch(db)
  if (anteriorId) lote.delete(doc(db, 'remarcacoes', anteriorId))
  lote.set(doc(db, 'remarcacoes', idRemarcacao(alunoId, semana, n)), {
    alunoId,
    deEm: Timestamp.fromMillis(deEm),
    paraEm: Timestamp.fromMillis(paraEm),
    semana,
    criadaEm: serverTimestamp(),
  })
  return lote.commit()
}

// Aluno (com mais de 24 h) ou coach: apaga a remarcação e a aula volta ao horário fixo.
// Do aluno: passe `aluno` ({ paraEm, deEm }) para liberar o horário novo e reocupar o original em config/ocupacao.
export async function cancelarRemarcacao(id: string, aluno?: { paraEm: number; deEm: number }) {
  await deleteDoc(doc(db, 'remarcacoes', id))
  if (aluno) { void liberarOcupacao(aluno.paraEm); void acrescentarOcupacao(aluno.deEm) }
}

// Avaliação física agendada (fase 5b). O id `{alunoId}_{mes}_{n}` limita a quantidade por mês (regras); `n` vem de primeiroNLivre.
// Aluno agenda para si e avisa o coach; o coach agenda para um aluno (sem aviso). `em` em ms.
export async function criarAgendamentoAvaliacao(alunoId: string, n: number, em: number, porCoach: boolean) {
  const mes = mesDe(em)
  await setDoc(doc(db, 'agendamentosAvaliacao', idAgendamento(alunoId, mes, n)), { alunoId, em: Timestamp.fromMillis(em), mes, criadaEm: serverTimestamp() })
  if (!porCoach) {
    void acrescentarOcupacao(em)
    avisarCoach('avaliacao')
  }
}
// Aluno troca o horário da própria avaliação (fase 7), com o antigo a mais de 24 h. Mesmo mês: update de `em` (o id leva o mês).
// Outro mês: apaga e cria no mesmo lote, com `n` = primeiroNLivre do mês novo (ignorado no mesmo mês). Ocupação e aviso como ao agendar.
export async function trocarAgendamentoAvaliacao(antigo: Agendamento, em: number, n: number) {
  const mes = mesDe(em)
  const novo = { em: Timestamp.fromMillis(em), criadaEm: serverTimestamp() }
  if (mes === antigo.mes) await updateDoc(doc(db, 'agendamentosAvaliacao', antigo.id), novo)
  else {
    const lote = writeBatch(db)
    lote.delete(doc(db, 'agendamentosAvaliacao', antigo.id))
    lote.set(doc(db, 'agendamentosAvaliacao', idAgendamento(antigo.alunoId, mes, n)), { alunoId: antigo.alunoId, mes, ...novo })
    await lote.commit()
  }
  void liberarOcupacao(antigo.em)
  void acrescentarOcupacao(em)
  avisarCoach('avaliacao')
}
export async function apagarAgendamentoAvaliacao(id: string, liberarEm?: number) {
  await deleteDoc(doc(db, 'agendamentosAvaliacao', id))
  if (liberarEm !== undefined) void liberarOcupacao(liberarEm)
}

// Reposições (fase 6). Desmarcação: o id `{alunoId}_{mes}_{n}` limita as do aluno por mês (regras); `n` vem de primeiroNLivre/nDoCoach.
// `em` = instante da aula fixa original (ms). O aluno só grava `repoe` e avisa o coach; o coach grava qualquer tipo, sem aviso.
export async function criarDesmarcacao(alunoId: string, n: number, em: number, tipo: TipoDesmarcacao, porCoach: boolean) {
  await setDoc(doc(db, 'desmarcacoes', idDesmarcacao(alunoId, mesDe(em), n)), { alunoId, em: Timestamp.fromMillis(em), tipo, criadaEm: serverTimestamp() })
  if (!porCoach) avisarCoach('desmarcou')
}
// Aluno (a mais de 24 h, sem reposição ligada) ou coach: desfaz a desmarcação. O coach pode levar a reposição junto (`reposicaoId`).
export function apagarDesmarcacao(id: string, reposicaoId?: string) {
  const lote = writeBatch(db)
  if (reposicaoId) lote.delete(doc(db, 'reposicoes', reposicaoId))
  lote.delete(doc(db, 'desmarcacoes', id))
  return lote.commit()
}
// Coach: troca o tipo de uma marcação. As faixas de n mudam (repoe 1..49, cancelada/falta 50..99), então apaga a antiga e grava a nova
// no mesmo lote; se havia reposição ligada, ela sai junto (só `repoe` dá direito).
export function trocarTipoDesmarcacao(antiga: Desmarcacao, tipo: TipoDesmarcacao, n: number, reposicaoId?: string) {
  const novoId = idDaTroca(antiga, n)
  // Mesmo id (cancelada e faltou): a regra só deixa mudar `tipo`, então é um update simples.
  if (novoId === antiga.id && !reposicaoId) return updateDoc(doc(db, 'desmarcacoes', antiga.id), { tipo })
  const lote = writeBatch(db)
  if (reposicaoId) lote.delete(doc(db, 'reposicoes', reposicaoId))
  lote.delete(doc(db, 'desmarcacoes', antiga.id))
  lote.set(doc(db, 'desmarcacoes', novoId), { alunoId: antiga.alunoId, em: Timestamp.fromMillis(antiga.em), tipo, criadaEm: serverTimestamp() })
  return lote.commit()
}
// Reposição de UMA desmarcação `repoe`: o id é o da desmarcação. `em` = horário da reposição (ms).
export async function criarReposicao(alunoId: string, desmarcacaoId: string, em: number, porCoach: boolean) {
  await setDoc(doc(db, 'reposicoes', desmarcacaoId), { alunoId, em: Timestamp.fromMillis(em), criadaEm: serverTimestamp() })
  if (!porCoach) {
    void acrescentarOcupacao(em)
    avisarCoach('reposicao')
  }
}
// Coach repõe uma aula que não está desmarcada (perdida, ou desmarcada de boca): grava a desmarcação `repoe` da aula de origem (`origemEm`,
// n da faixa do coach, nDoCoach) e depois a reposição em `novoEm` (qualquer dia e hora). Dois passos, não um lote: a regra da reposição
// confere se a desmarcação já existe (exists vê o estado de antes do lote). Se a segunda falhar, a desmarcação fica como crédito
// ("Reposições para marcar") e o coach só marca de novo. Sem aviso ao aluno.
export async function reporAula(alunoId: string, n: number, origemEm: number, novoEm: number) {
  await criarDesmarcacao(alunoId, n, origemEm, 'repoe', true)
  await criarReposicao(alunoId, idDesmarcacao(alunoId, mesDe(origemEm), n), novoEm, true)
}
// Aluno (a mais de 24 h) ou coach: cancela a reposição e o crédito volta.
// `liberarEm`: só o aluno passa (instante da reposição) para liberar o horário em config/ocupacao.
export async function cancelarReposicao(id: string, liberarEm?: number) {
  await deleteDoc(doc(db, 'reposicoes', id))
  if (liberarEm !== undefined) void liberarOcupacao(liberarEm)
}

export const informarPagamento = (uid: string) =>
  updateDoc(doc(db, 'usuarios', uid), { pagamentoInformadoEm: serverTimestamp() })

// Mantém o mesmo dia do mês do vencimento (+1 mês), pagando adiantado ou atrasado. Devolve o novo vencimento
// (YYYY-MM-DD) na hora e a gravação à parte: offline a promessa só resolve ao reconectar.
export function confirmarPagamento(uid: string, pagoAte: Timestamp | undefined) {
  const data = proximoVencimento(pagoAte, new Date())
  const gravando = updateDoc(doc(db, 'usuarios', uid), {
    pagoAte: Timestamp.fromDate(fimDoDiaSaoPaulo(data)),
    pagamentoInformadoEm: deleteField(),
  }).then(() => avisarPagamentoConfirmado(uid)) // só avisa o aluno depois que o servidor aceitou a gravação
  return { data, gravando }
}

const ERRO_EMAIL_EM_USO = 'Esse e-mail já tem conta — peça para o aluno entrar ou usar Esqueci minha senha'

// Cria a conta do aluno na instância secundária (o coach continua logado) com senha aleatória.
// O aluno cria a própria senha pelo link de sendPasswordResetEmail. Precisa de internet.
async function criarConta(email: string) {
  const a = authCadastro()
  try {
    const { user } = await createUserWithEmailAndPassword(a, email, `${crypto.randomUUID()}Aa1!`)
    return user.uid
  } catch (e) {
    if (e instanceof FirebaseError && e.code === 'auth/email-already-in-use') throw new Error(ERRO_EMAIL_EM_USO)
    throw e
  } finally {
    await signOut(a)
  }
}

// Academia escolhida no cadastro: entra como principal (o aluno novo não tem treino para reaplicar).
const comAcademia = (id?: string) => (id ? { academiaId: id, academiaIds: [id] } : {})

const perfilApp = (nome: string, email: string, pagoAte: string) => ({
  papel: 'aluno',
  status: 'ativo',
  pagoAte: Timestamp.fromDate(fimDoDiaSaoPaulo(pagoAte)),
  nome,
  email,
})

// Aluno que usa o app. Devolve o uid.
export async function criarAlunoComApp(a: { nome: string; email: string; pagoAte: string /* YYYY-MM-DD */; academiaId?: string }) {
  const uid = await criarConta(a.email)
  await setDoc(doc(db, 'usuarios', uid), { ...perfilApp(a.nome, a.email, a.pagoAte), ...comAcademia(a.academiaId), criadoEm: serverTimestamp() })
  await sendPasswordResetEmail(auth, a.email)
  return uid
}

// Aluno presencial: sem login, o coach anota as cargas. email '' (a lista de alunos busca por e-mail).
// Funciona offline: o id sai na hora; `gravado` só resolve quando o servidor confirma (como salvarMeso).
export function criarAlunoPresencial(a: { nome: string; academiaId?: string }) {
  const ref = doc(collection(db, 'usuarios'))
  const gravado = setDoc(ref, { papel: 'aluno', status: 'ativo', presencial: true, nome: a.nome, email: '', ...comAcademia(a.academiaId), criadoEm: serverTimestamp() })
  return { id: ref.id, gravado }
}

// Presencial -> aluno com app, mantendo o histórico. Ordem pensada para nunca perder dados;
// se falhar no meio, chamar de novo continua de onde parou:
// 1. cria a conta (ou reaproveita a anotada em migradoPara) e anota migradoPara no perfil antigo;
// 2. cria o perfil novo; 3. troca alunoId de mesos, registros, relatórios e avaliações e leva as anotações (lotes de 400; os ids dos
// registros só têm o mesoId, continuam válidos; relatórios depois dos mesos, que a regra confere o dono
// do meso); 4. apaga o perfil antigo; 5. e-mail de senha.
export async function darAcessoAoApp(idPresencial: string, a: { email: string; pagoAte: string /* YYYY-MM-DD */ }) {
  const antigo = doc(db, 'usuarios', idPresencial)
  const s = await getDoc(antigo)
  if (!s.exists()) throw new Error('Aluno não encontrado')
  const p = s.data() as Usuario & { migradoPara?: string }
  if (!p.presencial) throw new Error('Esse aluno já usa o app')
  let uid = p.migradoPara
  if (!uid) {
    uid = await criarConta(a.email)
    await updateDoc(antigo, { migradoPara: uid })
  }
  // Nascimento e altura vão junto: as avaliações só guardam a idade, então perder o nascimento seria definitivo.
  // Academias também: sem elas o aluno perderia os vínculos ao ganhar o app.
  await setDoc(doc(db, 'usuarios', uid), {
    ...perfilApp(p.nome, a.email, a.pagoAte),
    ...(p.nascimento ? { nascimento: p.nascimento } : {}),
    ...(p.alturaCm != null ? { alturaCm: p.alturaCm } : {}),
    ...(p.academiaId ? { academiaId: p.academiaId } : {}),
    ...(p.academiaIds?.length ? { academiaIds: p.academiaIds } : {}),
    criadoEm: p.criadoEm ?? serverTimestamp(),
  })
  for (const col of ['mesos', 'registros', 'relatorios', 'notasVolume', 'avaliacoes', 'anamneses', 'fisioOrientacoes', 'fisioDores', 'fisioCheckins', 'midias']) {
    // Do servidor (nunca do cache): offline dá erro antes de apagar o perfil antigo.
    const docs = (await getDocsFromServer(query(collection(db, col), where('alunoId', '==', idPresencial)))).docs
    // As regras do relatório, da avaliação e da anamnese exigem atualizadoEm da hora do servidor; registros não (atualizadoEm deles é a janela de 14 dias).
    const campos = ['relatorios', 'avaliacoes', 'anamneses', 'fisioOrientacoes', 'fisioDores', 'fisioCheckins'].includes(col) ? { alunoId: uid, atualizadoEm: serverTimestamp() } : { alunoId: uid }
    for (let i = 0; i < docs.length; i += 400) {
      const b = writeBatch(db)
      for (const d of docs.slice(i, i + 400)) b.update(d.ref, campos)
      await b.commit()
    }
  }
  // Anotações dos exercícios (notas/{id}): o id é o do aluno, então copia para o id novo e só depois apaga a antiga.
  // Com merge: repetir depois de uma queda no meio não apaga o que já foi copiado.
  const notas = await getDocFromServer(doc(db, 'notas', idPresencial))
  if (notas.exists()) {
    await setDoc(doc(db, 'notas', uid), { ...notas.data(), alunoId: uid, atualizadoEm: serverTimestamp() }, { merge: true })
    await deleteDoc(notas.ref)
  }
  // Pausa PAR-Q (pausasParq/{id}): leva para o uid novo, senão o aluno presencial com "sim" grave perderia a pausa ao ganhar o app.
  // Cria a nova antes de apagar a antiga, no mesmo lote; repetir depois de uma queda é inofensivo.
  const pausa = await getDocFromServer(doc(db, 'pausasParq', idPresencial))
  if (pausa.exists()) {
    const b = writeBatch(db)
    b.set(doc(db, 'pausasParq', uid), { alunoId: uid })
    b.delete(pausa.ref)
    await b.commit()
  }
  await deleteDoc(antigo)
  await sendPasswordResetEmail(auth, a.email)
  return uid
}

// Painel: registros atualizados nos últimos 14 dias (desde o início do dia em São Paulo).
// Filtro de um campo só: usa o índice automático, sem índice composto. Estável durante o dia.
export const consultaRegistrosRecentes = (agora: Date) =>
  query(collection(db, 'registros'), where('atualizadoEm', '>=', Timestamp.fromMillis(inicioJanela(agora, 14))))

// Cria (mesoId null) ou substitui a prescrição. updateDoc troca cada campo de topo inteiro
// (sem mesclar mapas), então treinos/semanas/trocas removidos não sobram.
// O id sai na hora (gerado no aparelho); `gravado` só resolve quando o servidor confirma —
// offline, não espere por ele para navegar.
// Edição não regrava alunoId: um editor aberto durante darAcessoAoApp devolveria o id antigo.
// Campos de uma edição (updateDoc não mescla mapas, mas não remove campo ausente):
// Sem receita no editor, apaga a do documento.
// Idem para a ordem de trocas e adições (#366): sem ordem, o campo sai do documento.
// Idem para o teto de séries (#383): campo vazio = sem teto, que precisa sair do documento.
// Idem para o tempo limite (vazio = sem limite) e a trava de tempo (desligada = sem o campo).
function camposDeEdicao(nome: string, meso: Meso) {
  const dados = { nome, ...mesoParaDoc(meso), atualizadoEm: serverTimestamp() }
  return { ...dados, ...(!meso.receita && { receita: deleteField() }), ...(!dados.ordens && { ordens: deleteField() }), ...(meso.tetoSeries == null && { tetoSeries: deleteField() }), ...(meso.tempoLimiteMin == null && { tempoLimiteMin: deleteField() }), ...(meso.tempoTrava !== true && { tempoTrava: deleteField() }) }
}

export function salvarMeso(mesoId: string | null, alunoId: string, nome: string, meso: Meso) {
  if (mesoId) return { id: mesoId, gravado: updateDoc(doc(db, 'mesos', mesoId), camposDeEdicao(nome, meso)) }
  const dados = { nome, ...mesoParaDoc(meso), atualizadoEm: serverTimestamp() }
  const ref = doc(collection(db, 'mesos'))
  return { id: ref.id, gravado: setDoc(ref, { ...dados, alunoId, criadoEm: serverTimestamp() }) }
}

// Próximo ciclo usa identidade fixa pela origem, impedindo duas criações simultâneas pelo app e conector.
// Transação exige conexão: nunca abre um editor para um documento ainda não confirmado.
// O ciclo mudou entre a tela e a gravação (outra aba, outro aparelho, virada do dia): nada foi gravado.
export const CICLO_MUDOU = 'O ciclo mudou. Atualize a tela e confira de novo.'

// `inicioEsperado`: a data que o coach viu (e confirmou, se for hoje). Se o cálculo na hora de gravar der outra
// data, não grava: evita publicar para o aluno um ciclo que ele não confirmou.
export async function salvarProximoMeso(origemId: string, alunoId: string, nome: string, inicioEsperado?: string) {
  const origem = doc(db, 'mesos', origemId)
  const destino = doc(db, 'mesos', await proximoMesoId(origemId))
  await runTransaction(db, async (tx) => {
    const [fonte, existente] = await Promise.all([tx.get(origem), tx.get(destino)])
    if (!fonte.exists() || fonte.data().alunoId !== alunoId) throw new Error('Mesociclo de origem não encontrado.')
    if (existente.exists()) throw new Error('Já existe um próximo mesociclo para este ciclo. Atualize a tela.')
    const original = docParaMeso(fonte.data() as MesoDoc)
    const inicio = inicioDoProximo(fimISO(original), hojeMaisDias(0))
    if (inicioEsperado && inicio !== inicioEsperado) throw new Error(CICLO_MUDOU)
    const meso = continuarDoPico(original, { ...original, polimentos: {}, inicio })
    tx.set(destino, { nome, ...mesoParaDoc(meso), alunoId, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() })
  })
  return destino.id
}

// Importa um meso da planilha com as cargas já registradas, tudo num lote só (tudo ou nada).
// Sem a data real do treino: meio-dia (SP) do dia estimado = início + semana + treino, nunca hoje (não aparece como "Feito hoje" para o coach).
// Offline: o id sai na hora e `gravado` resolve quando o servidor confirmar (como salvarMeso).
export async function importarMeso(alunoId: string, nome: string, { meso, registros }: Importado) {
  const iguais = await getDocs(query(collection(db, 'mesos'), where('alunoId', '==', alunoId), where('nome', '==', nome)))
  if (!iguais.empty) throw new Error(`Este aluno já tem um mesociclo chamado "${nome}".`)
  const b = writeBatch(db)
  const ref = doc(collection(db, 'mesos'))
  b.set(ref, { nome, ...mesoParaDoc(meso), atualizadoEm: serverTimestamp(), alunoId, criadoEm: serverTimestamp() })
  for (const r of registros) {
    const ms = Date.parse(`${meso.inicio}T15:00:00Z`) + ((r.semana - 1) * 7 + (r.treino - 1)) * 864e5
    const quando = Timestamp.fromMillis(Math.min(ms, Date.now() - 864e5))
    b.set(doc(db, 'registros', registroId(ref.id, r.semana, r.treino)), {
      alunoId, mesoId: ref.id, semana: r.semana, treino: r.treino,
      realizado: r.realizado, realizadoEm: r.realizado ? quando : null, cargas: r.cargas, atualizadoEm: quando,
    })
  }
  return { id: ref.id, gravado: b.commit() }
}

// Treino do dia ajustado no presencial (só aquela semana + treino). Grava só o campo da sessão, nunca o meso
// inteiro: offline fica na fila e o editor do meso não o apaga (mesoParaDoc não leva `sessoes`).
export const salvarSessaoEditada = (mesoId: string, s: SessaoEditada) =>
  updateDoc(doc(db, 'mesos', mesoId), new FieldPath('sessoes', `${s.semana}-${s.treino}`), s, new FieldPath('prescricoesRegistradas', `${s.semana}-${s.treino}`), null)
export const voltarAoPlanejado = (mesoId: string, semana: number, treino: number) =>
  updateDoc(doc(db, 'mesos', mesoId), new FieldPath('sessoes', `${semana}-${treino}`), deleteField(), new FieldPath('prescricoesRegistradas', `${semana}-${treino}`), null)

// Diário privado da decisão. Cada nota guarda o recorte visto, inclusive quando o meso mudar.
export const anotarVolume = (alunoId: string, recorte: string, texto: string) =>
  addDoc(collection(db, 'notasVolume'), { alunoId, recorte, texto, em: serverTimestamp() })
export const apagarNotaVolume = (id: string) => deleteDoc(doc(db, 'notasVolume', id))

export const salvarFocoCarga = (id: string, semana: number, foco: FocoCarga | null) =>
  updateDoc(doc(db, 'mesos', id), new FieldPath('focosCarga', `w${semana}`), foco ?? deleteField())

// Dica de carga do coach para o aluno (#425): só o campo dicasCarga.<semana-treino>.<slotId>, nunca o meso inteiro
// (offline fica na fila; o editor do meso e o conector não o apagam, ver mesoParaDoc). null tira a dica.
// Nunca grava registro: a carga é do aluno (o campo dele continua em branco).
export const salvarDicaCarga = (mesoId: string, semana: number, treino: number, slotId: string, dica: DicaCarga | null) =>
  updateDoc(doc(db, 'mesos', mesoId), new FieldPath('dicasCarga', `${semana}-${treino}`, slotId), dica ? { kg: dica.kg, aceitou: dica.aceitou, exercicio: dica.exercicio, maquina: dica.maquina, doisLados: dica.doisLados } : deleteField(),
    // Tirar uma dica manual depois não ressuscita a sugestão automática anterior.
    new FieldPath('focosCarga', `w${semana}`, 'treinos', `t${treino}`, slotId), deleteField())
    .catch((e) => {
      registrarErro('gravacao', `dicaCarga: ${e?.code ?? e}`, e)
      throw e
    })

// Marca que o coach adaptou o treino (o aluno vê o aviso uma vez).
export const marcarAdaptado = (mesoId: string) => updateDoc(doc(db, 'mesos', mesoId), { adaptadoEm: serverTimestamp() })

// Apaga o meso, os registros (cargas) e o relatório dele. Meso por último: se cair no meio, ele continua
// na lista e é só excluir de novo. Lê do servidor (nunca do cache): offline dá erro sem apagar nada.
export async function excluirMeso(mesoId: string) {
  const regs = (await getDocsFromServer(query(collection(db, 'registros'), where('mesoId', '==', mesoId)))).docs
  for (let i = 0; i < regs.length; i += 400) {
    const b = writeBatch(db)
    for (const d of regs.slice(i, i + 400)) b.delete(d.ref)
    await b.commit()
  }
  await deleteDoc(doc(db, 'relatorios', mesoId))
  await deleteDoc(doc(db, 'mesos', mesoId))
}

// Apaga o aluno de vez: registros, relatórios, mesos, cardios, feedbacks com nome, avaliações físicas, notas e, por último, o perfil (se cair no meio, o
// perfil arquivado continua na lista e é só apagar de novo). Do servidor: offline dá erro sem apagar.
// Antes de tudo grava o pedido exclusoes/{uid}: se cair no meio, o workflow diário "Limpeza LGPD"
// (tools/limpeza-lgpd.mjs) termina o serviço. É ele que apaga o login (Auth), os erros (logs) e os
// backups do aluno, e por fim o pedido.
export async function apagarAluno(uid: string) {
  await getDocFromServer(doc(db, 'usuarios', uid)) // offline: erro na hora (senão o pedido ficaria na fila e a tela esperando)
  await setDoc(doc(db, 'exclusoes', uid), { em: serverTimestamp() })
  for (const col of ['registros', 'relatorios', 'mesos', 'cardios', 'notasVolume', 'feedbacks', 'avaliacoes', 'anamneses', 'fisioOrientacoes', 'fisioDores', 'fisioCheckins', 'remarcacoes', 'agendamentosAvaliacao', 'desmarcacoes', 'reposicoes']) {
    const docs = (await getDocsFromServer(query(collection(db, col), where('alunoId', '==', uid)))).docs
    for (let i = 0; i < docs.length; i += 400) {
      const b = writeBatch(db)
      for (const d of docs.slice(i, i + 400)) b.delete(d.ref)
      await b.commit()
    }
  }
  await deleteDoc(doc(db, 'notas', uid))
  await deleteDoc(doc(db, 'fotos', uid))
  await deleteDoc(doc(db, 'ranking', uid))
  await deleteDoc(doc(db, 'agenda', uid))
  await deleteDoc(doc(db, 'usuarios', uid))
}

// Copia só a prescrição; registros (cargas) e relatório nunca são copiados.
export async function duplicarMeso(mesoId: string, novoAlunoId: string, novoNome: string) {
  const s = await getDoc(doc(db, 'mesos', mesoId))
  if (!s.exists()) throw new Error('Meso não encontrado')
  return salvarMeso(null, novoAlunoId, novoNome, docParaMeso(s.data() as MesoDoc))
}

// Alertas arquivados (arquivados/{chave} = { em }; chave = chaveAlerta em alertas.ts). Sem await (offline).
export const arquivarAlerta = (chave: string) => setDoc(doc(db, 'arquivados', chave), { em: serverTimestamp() })
export const desarquivarAlerta = (chave: string) => deleteDoc(doc(db, 'arquivados', chave))

// Vídeo de demonstração do exercício (videos/{exercicioId}); dados de dadosVideo em videos.ts, null = "A gravar".
// Substitui o doc inteiro (link ou nota apagados somem). Sem await (offline).
export const gravarVideo = (exercicioId: string, dados: Record<string, string> | null) =>
  dados ? setDoc(doc(db, 'videos', exercicioId), { ...dados, em: serverTimestamp() }) : deleteDoc(doc(db, 'videos', exercicioId))

// Cardio do dia (cardios/{uid}_{dia}). Substitui o doc inteiro; sem await (offline) e sem campos undefined.
export const registrarCardio = (uid: string, dia: string, c: { tipo?: TipoCardio; min?: number }) =>
  setDoc(doc(db, 'cardios', idCardio(uid, dia)), { alunoId: uid, dia, em: serverTimestamp(), ...(c.tipo ? { tipo: c.tipo } : {}), ...(c.min ? { min: c.min } : {}) })
export const desfazerCardio = (uid: string, dia: string) => deleteDoc(doc(db, 'cardios', idCardio(uid, dia)))

// Sua opinião (feedbacks/{id automático}). Sem await (offline): o envio fica na fila e sobe sozinho.
// O aluno nunca lê feedbacks (nem o próprio); só o coach lê, marca como lido e apaga.
export const enviarFeedback = (f: NovoFeedback) => addDoc(collection(db, 'feedbacks'), { ...f, em: serverTimestamp() })
export const marcarFeedbackLido = (id: string, lido: boolean) => updateDoc(doc(db, 'feedbacks', id), { lido })
export const apagarFeedback = (id: string) => deleteDoc(doc(db, 'feedbacks', id))

// Report do beta (selo Beta ou balançar o celular): reports/{id}. Só o coach lê, marca e apaga.
export const enviarReport = (r: NovoReport) => addDoc(collection(db, 'reports'), { ...r, em: serverTimestamp() })
export const marcarReportLido = (id: string, lido: boolean) => updateDoc(doc(db, 'reports', id), { lido })
export const apagarReport = (id: string) => deleteDoc(doc(db, 'reports', id))

// Apaga os arquivados com mais de 14 dias que não batem com nenhum alerta atual (chavesAtuais em
// calcularAlertas.ts). Chamar só com tudo carregado. Erro vai para o log; ninguém espera a promessa.
export function limparArquivadosAntigos(docs: { id: string; em?: Timestamp | null }[], chavesAtuais: Set<string>, agora: Date) {
  const ids = arquivadosVencidos(docs, chavesAtuais, agora)
  if (ids.length === 0) return Promise.resolve()
  const b = writeBatch(db)
  for (const id of ids.slice(0, 400)) b.delete(doc(db, 'arquivados', id))
  return b.commit().catch((e) => registrarErro('gravacao', `arquivados: ${e?.code ?? e}`, e))
}

// Relatório do fim do ciclo: relatorios/{mesoId}. Só o comentário e se está liberado; os números são
// calculados na hora (relatorio.ts). Sempre setDoc com merge e todos os campos (a regra exige todos).
// Rascunho: o aluno não vê. Liberar: o aluno vê (liberar de novo atualiza o texto e liberadoEm).
const relatorio = (mesoId: string, alunoId: string, comentario: string, liberado: boolean) =>
  setDoc(
    doc(db, 'relatorios', mesoId),
    {
      alunoId,
      mesoId,
      comentario: comentario.trim().slice(0, 3000),
      liberado,
      liberadoEm: liberado ? serverTimestamp() : null,
      atualizadoEm: serverTimestamp(),
    },
    { merge: true },
  )
export const salvarRelatorio = (mesoId: string, alunoId: string, comentario: string) => relatorio(mesoId, alunoId, comentario, false)
export const liberarRelatorio = (mesoId: string, alunoId: string, comentario: string) => relatorio(mesoId, alunoId, comentario, true)
// Volta a rascunho sem mexer no comentário.
export const recolherRelatorio = (mesoId: string) =>
  setDoc(doc(db, 'relatorios', mesoId), { liberado: false, liberadoEm: null, atualizadoEm: serverTimestamp() }, { merge: true })

// Avaliação física: avaliacoes/{id automático} (dado de saúde; plano em docs/plano-avaliacao.md).
// Grava o documento INTEIRO (sem merge): só o coach edita, num formulário, e medida apagada precisa sumir.
// A tela não espera (offline). Rascunho: o aluno não vê. Liberar de novo atualiza o texto e liberadoEm.
export const novaAvaliacaoId = () => doc(collection(db, 'avaliacoes')).id
export const salvarAvaliacao = (id: string, f: AvaliacaoForm, liberado: boolean) =>
  setDoc(doc(db, 'avaliacoes', id), { ...paraDoc(f), liberado, liberadoEm: liberado ? serverTimestamp() : null, atualizadoEm: serverTimestamp() })
// Coach: nascimento e altura ficam fixos no perfil do aluno e pré-preenchem as próximas avaliações.
export const salvarPerfilFisico = (uid: string, d: { nascimento?: string; alturaCm?: number }) =>
  updateDoc(doc(db, 'usuarios', uid), {
    ...(d.nascimento ? { nascimento: d.nascimento } : {}),
    ...(d.alturaCm != null ? { alturaCm: d.alturaCm } : {}),
  })
export const recolherAvaliacao = (id: string) =>
  updateDoc(doc(db, 'avaliacoes', id), { liberado: false, liberadoEm: null, atualizadoEm: serverTimestamp() })
export const apagarAvaliacao = (id: string) => deleteDoc(doc(db, 'avaliacoes', id))

// Anamnese do aluno: uma versão nova por envio (nunca sobrescreve). Sem await na tela (offline).
// Valide com validarRespostas antes: offline, a regra recusaria só ao sincronizar, em silêncio.
// Lead da demo (`demo`): id fixo a_{uid}, uma vez só (a regra do meso demo lê este caminho e não deixa regravar).
export const enviarAnamnese = (alunoId: string, r: Respostas, demo = false) => {
  const dados = { alunoId, versao: VERSAO_ANAMNESE, origem: 'aluno', r, em: serverTimestamp(), atualizadoEm: serverTimestamp() }
  return gravarAnamnese(alunoId, r, demo ? doc(db, 'anamneses', anamneseDemoId(alunoId)) : doc(collection(db, 'anamneses')), dados)
}

// "Sim" grave no PAR-Q: a pausa vai no MESMO lote da anamnese (a regra recusa a anamnese sem ela) e só o coach a tira.
// A pausa guarda só o alunoId, então regravá-la quando já existe não muda nada e a regra aceita.
const gravarAnamnese = (alunoId: string, r: Respostas, ref: ReturnType<typeof doc>, dados: object) => {
  const lote = writeBatch(db)
  lote.set(ref, dados)
  if (parqGrave(r)) lote.set(doc(db, 'pausasParq', alunoId), { alunoId })
  return lote.commit()
}

// Coach: nova versão (corrige ou lança pelo aluno presencial), já vista. Anotação e "vista" mexem só
// em obsCoach/vistaEm (a regra recusa qualquer outro campo). Nunca log de resposta.
// `primeira` (o aluno ainda não tem anamnese): grava no id fixo a_{uid}, o mesmo que a regra do treino demo lê
// (lead que o coach lança antes de responder). Depois disso, versões novas com id automático, como sempre.
export const novaVersaoCoach = (alunoId: string, r: Respostas, primeira = false) => {
  const dados = { alunoId, versao: VERSAO_ANAMNESE, origem: 'coach', r, em: serverTimestamp(), atualizadoEm: serverTimestamp(), vistaEm: serverTimestamp() }
  return gravarAnamnese(alunoId, r, primeira ? doc(db, 'anamneses', anamneseDemoId(alunoId)) : doc(collection(db, 'anamneses')), dados)
}
export const anotarAnamnese = (id: string, obsCoach: string) => updateDoc(doc(db, 'anamneses', id), { obsCoach, atualizadoEm: serverTimestamp() })
export const marcarAnamneseVista = (id: string) => updateDoc(doc(db, 'anamneses', id), { vistaEm: serverTimestamp(), atualizadoEm: serverTimestamp() })
// Libera o treino pausado por saúde: marca cada anamnese grave ainda sem liberação e apaga a pausa do servidor
// (sem ela o aluno volta a ler os mesos e gravar registros). Um lote só; vale offline.
export const liberarTreinoSaude = (alunoId: string, ids: string[]) => {
  const lote = writeBatch(db)
  for (const id of ids) lote.update(doc(db, 'anamneses', id), { liberadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() })
  lote.delete(doc(db, 'pausasParq', alunoId))
  return lote.commit()
}

// ---------- aluno ----------

// Estratégia de gravação do registro: setDoc com { merge: true } e identidade sempre junto.
// - 1ª gravação cria o documento; as seguintes mesclam campo a campo (cargas.<slotId>.sN),
//   sem apagar outras cargas nem outros campos.
// - A regra de update aceita: diff() só conta chaves cujo valor mudou, e alunoId/mesoId/
//   semana/treino vão com o mesmo valor (coberto em tests/rules.test.ts).
// - Funciona offline: não depende de o app já ter visto o documento. Já updateDoc em um
//   documento que só existe no servidor (ex.: criado em outro aparelho) ou que ainda não
//   existe falharia só na sincronização com not-found — e a carga se perderia.
const registro = (mesoId: string, alunoId: string, semana: number, treino: number, campos: object) => {
  const id = registroId(mesoId, semana, treino)
  const gravacao = setDoc(
    doc(db, 'registros', id),
    { alunoId, mesoId, semana, treino, ...campos, atualizadoEm: serverTimestamp() },
    { merge: true },
  )
  acompanharSeries(chavesDeSeries(mesoId, id, campos), gravacao) // faixa "N séries esperando internet"
  return gravacao.catch((e) => {
    registrarErro('gravacao', `registro: ${e?.code ?? e}`, e)
    throw e
  })
}

export const registrarCarga = (
  mesoId: string,
  alunoId: string,
  semana: number,
  treino: number,
  slotId: string,
  coluna: number, // 0-based, como no motor
  kg: number | null,
  aparelho?: AparelhoNaGravacao, // aparelho da série, na MESMA gravação (gravacaoMaquina.ts)
) => registro(mesoId, alunoId, semana, treino, { cargas: { [slotId]: { [`s${coluna + 1}`]: kg } }, ...aparelho?.(slotId, [[coluna, kg]]) })

// Exercício de 2 lados: total (esq + dir + corpo) em `cargas` e esquerdo em `lados`, na MESMA gravação
// (nunca um sem o outro). esq ou dir null apaga os dois.
export const registrarCargaLados = (
  mesoId: string,
  alunoId: string,
  semana: number,
  treino: number,
  slotId: string,
  coluna: number, // 0-based, como no motor
  esq: number | null,
  dir: number | null,
  pc = 0,
  aparelho?: AparelhoNaGravacao,
) => {
  const apagar = esq == null || dir == null
  const campo = `s${coluna + 1}`
  const total = apagar ? null : totalLados(esq, dir, pc)
  return registro(mesoId, alunoId, semana, treino, {
    cargas: { [slotId]: { [campo]: total } },
    lados: { [slotId]: { [campo]: apagar ? null : esq } },
    ...aparelho?.(slotId, [[coluna, total]]),
  })
}

// kg ou lb do exercício nesta sessão (#450): unidades.<slotId>. Só a unidade da tela: a carga continua gravada em kg.
export const registrarUnidade = (
  mesoId: string,
  alunoId: string,
  semana: number,
  treino: number,
  slotId: string,
  unidade: 'kg' | 'lb',
) => registro(mesoId, alunoId, semana, treino, { unidades: { [slotId]: unidade } })

// Reps feitas (opcional): mesmo caminho campo a campo das cargas (reps.<slotId>.sN).
export const registrarReps = (
  mesoId: string,
  alunoId: string,
  semana: number,
  treino: number,
  slotId: string,
  coluna: number, // 0-based, como no motor
  n: number | null,
) => registro(mesoId, alunoId, semana, treino, { reps: { [slotId]: { [`s${coluna + 1}`]: n } } })

// Série confirmada (#370): ok.<slotId>.sN = true; null desfaz (apaga o campo no merge).
export const confirmarSerie = (
  mesoId: string,
  alunoId: string,
  semana: number,
  treino: number,
  slotId: string,
  coluna: number, // 0-based, como no motor
  ok: true | null,
) => registro(mesoId, alunoId, semana, treino, { ok: { [slotId]: { [`s${coluna + 1}`]: ok ?? deleteField() } } })

// "Registrar" da isometria (#362/#370): segundos feitos e, se pedido, o OK da série numa gravação só (conta como o OK).
export const registrarSerieIsometrica = (
  mesoId: string,
  alunoId: string,
  semana: number,
  treino: number,
  slotId: string,
  coluna: number, // 0-based, como no motor
  segundos: number,
  confirmar: boolean,
) => {
  const campo = `s${coluna + 1}`
  return registro(mesoId, alunoId, semana, treino, {
    reps: { [slotId]: { [campo]: segundos } },
    ...(confirmar ? { ok: { [slotId]: { [campo]: true } } } : {}),
  })
}

// "Série feita" no treino em foco: OK, carga (e lado esquerdo) e reps numa gravação só.
export const registrarSerieFeita = (
  mesoId: string,
  alunoId: string,
  semana: number,
  treino: number,
  slotId: string,
  coluna: number, // 0-based, como no motor
  v: { total?: number | null; esq?: number | null; reps?: number | null },
  ok = true,
) => {
  const um = (x: unknown) => ({ [slotId]: { [`s${coluna + 1}`]: x } })
  return registro(mesoId, alunoId, semana, treino, {
    ...(v.total !== undefined ? { cargas: um(v.total) } : {}),
    ...(v.esq !== undefined ? { lados: um(v.esq) } : {}),
    ...(v.reps !== undefined ? { reps: um(v.reps) } : {}),
    ...(ok ? { ok: um(true) } : {}),
  })
}

// Repetições que o aluno ainda faria no fim da série (RIR: 0, 1, 2 ou 3 = 3 ou mais): rir.<slotId>.s<n>. null limpa.
export const registrarRir = (
  mesoId: string,
  alunoId: string,
  semana: number,
  treino: number,
  slotId: string,
  coluna: number, // 0-based, como no motor
  n: 0 | 1 | 2 | 3 | null,
) => registro(mesoId, alunoId, semana, treino, { rir: { [slotId]: { [`s${coluna + 1}`]: n } } })

// Peso do corpo usado no exercício com PC (0 = desligado): pc.<slotId>.
// `cargas` (de `rebasear`) vai na MESMA gravação: pc e cargas nunca ficam meio trocados, nem num snapshot no meio.
export const registrarPc = (
  mesoId: string,
  alunoId: string,
  semana: number,
  treino: number,
  slotId: string,
  kg: number,
  cargas: { coluna: number; kg: number }[] = [],
  aparelho?: AparelhoNaGravacao,
) =>
  registro(mesoId, alunoId, semana, treino, {
    pc: { [slotId]: kg },
    ...(cargas.length > 0 && { cargas: { [slotId]: Object.fromEntries(cargas.map((c) => [`s${c.coluna + 1}`, c.kg])) } }),
    ...(cargas.length > 0 && aparelho?.(slotId, cargas.map((c) => [c.coluna, c.kg]))),
  })

export const salvarPeso = (uid: string, kg: number) => updateDoc(doc(db, 'usuarios', uid), { pesoKg: kg })

// Perfil do aluno (aba Conta). Nome: 1..80 caracteres (nomeValido nas regras).
export const salvarNome = (uid: string, nome: string) => updateDoc(doc(db, 'usuarios', uid), { nome: nome.trim().slice(0, 80) })
export const salvarSelo = (uid: string, selo: boolean) => updateDoc(doc(db, 'usuarios', uid), { selo })
// Escolha da carga sugerida pelas repetições (RM): vale para aluno e coach, cada um no próprio perfil.
export const salvarEstimativaRm = (uid: string, estimativaRm: boolean) => updateDoc(doc(db, 'usuarios', uid), { estimativaRm })
// Coach (#450): "Ver cargas em lb". Só a tela converte; as cargas continuam em kg. A regra deixa o coach mexer no próprio perfil.
export const salvarCargasEmLb = (uid: string, cargasEmLb: boolean) => updateDoc(doc(db, 'usuarios', uid), { cargasEmLb })

// Ranking dos alunos (opt-in). Ligar só marca o perfil (o coach grava ranking/{uid} ao abrir o ranking). Desligar apaga
// o próprio ranking/{uid} no mesmo lote, para sair da lista na hora.
export async function salvarRankingPublico(uid: string, ligado: boolean) {
  const b = writeBatch(db)
  b.update(doc(db, 'usuarios', uid), { rankingPublico: ligado })
  if (!ligado) b.delete(doc(db, 'ranking', uid))
  await b.commit()
}

// Prêmio por feedback (só o coach grava; o aluno não tem permissão nas regras): coroa por 30 dias + ajuste de treino na frente.
export const darCoroa = (uid: string, agoraMs = Date.now()) =>
  updateDoc(doc(db, 'usuarios', uid), { vozDoAppAte: Timestamp.fromMillis(agoraMs + DIAS_COROA * 86_400_000), ajustePrioritario: true })
export const concluirAjustePrioritario = (uid: string) => updateDoc(doc(db, 'usuarios', uid), { ajustePrioritario: deleteField() })
// img: data URL JPEG já reduzida (reduzirFoto em src/lib/foto.ts).
export const salvarFoto = (uid: string, img: string) => setDoc(doc(db, 'fotos', uid), { img, atualizadoEm: serverTimestamp() })
export const apagarFoto = (uid: string) => deleteDoc(doc(db, 'fotos', uid))

// Aceite da Política de Privacidade (consentimento da LGPD, inclusive para dados de saúde).
export const aceitarPrivacidade = (uid: string) =>
  updateDoc(doc(db, 'usuarios', uid), { privacidadeEm: serverTimestamp(), privacidadeVersao: VERSAO_PRIVACIDADE })

// A hora do fim (realizadoEm) só é gravada na 1ª conclusão. "Desfazer" não a apaga e concluir de novo a mantém:
// senão o treino antigo reaberto ganharia fim = agora e contaria como feito hoje, com duração de dias.
// `jaTemFim`: o registro já tem realizadoEm confirmado (legado com realizadoEm nulo recebe uma hora nova).
export const marcarRealizado = (mesoId: string, alunoId: string, semana: number, treino: number, realizado: boolean, jaTemFim = false) =>
  registro(mesoId, alunoId, semana, treino, { realizado, ...(realizado && !jaTemFim && { realizadoEm: serverTimestamp() }) })

// "Desfazer" logo depois de concluir: apaga a hora do fim para o relógio voltar a contar do início original.
export const reabrirTreino = (mesoId: string, alunoId: string, semana: number, treino: number) =>
  registro(mesoId, alunoId, semana, treino, { realizado: false, realizadoEm: deleteField() })

// Primeira ação do aluno no treino: o chamador só chama se o registro ainda não tem inicioEm.
export const marcarInicio = (mesoId: string, alunoId: string, semana: number, treino: number, prescricaoRegistrada?: string) =>
  registro(mesoId, alunoId, semana, treino, { inicioEm: serverTimestamp(), ...(prescricaoRegistrada && prescricaoRegistrada.length <= 60_000 && { prescricaoRegistrada }) })
    // Outro aparelho pode já ter criado a cópia imutável. As cargas não dependem dela.
    .catch((e) => { if (!prescricaoRegistrada) throw e; return registro(mesoId, alunoId, semana, treino, { inicioEm: serverTimestamp() }) })

// Cancelar treino iniciado: UM updateDoc que apaga inicioEm e cada campo já gravado (campo a campo, como
// registrarCarga/Reps/Pc), para uma carga que chegar depois de outro aparelho não ser apagada. Sem registro, não faz nada.
export const cancelarTreino = (mesoId: string, semana: number, treino: number, atual: RegistroGravado | undefined) => {
  if (!atual) return
  const apagar: Record<string, unknown> = { inicioEm: deleteField(), atualizadoEm: serverTimestamp() }
  for (const caminho of caminhosParaCancelar(atual)) apagar[caminho] = deleteField()
  updateDoc(doc(db, 'registros', registroId(mesoId, semana, treino)), apagar).catch((e) =>
    registrarErro('gravacao', `registro: ${e?.code ?? e}`, e), // ninguém espera esta promessa: não relança
  )
}

// Anotação do aluno por exercício (vale em todas as semanas/mesos), com a data em que foi escrita.
// '' = apaga a anotação e a data (aluno ou coach, depois de confirmar).
// `outras`: chaves do mesmo exercício com outro nome (antigo/novo do catálogo, ver notaDoExercicio); saem para a
// anotação ficar só sob o nome atual.
export const salvarNota = (alunoId: string, exercicio: string, texto: string, outras: string[] = []) => {
  const t = texto.trim().slice(0, 300)
  const apagar = Object.fromEntries(outras.filter((k) => k !== exercicio).map((k) => [k, deleteField()]))
  return setDoc(
    doc(db, 'notas', alunoId),
    {
      alunoId,
      exercicios: { ...apagar, [exercicio]: t || deleteField() },
      datas: { ...apagar, [exercicio]: t ? serverTimestamp() : deleteField() },
      atualizadoEm: serverTimestamp(),
    },
    { merge: true },
  )
}

// ---------- login ----------

export const entrar = (email: string, senha: string) => signInWithEmailAndPassword(auth, email.trim(), senha)

// E-mail em pt-BR (auth.languageCode em firebase.ts).
export const recuperarSenha = (email: string) => sendPasswordResetEmail(auth, email.trim())

// Página /acao (links dos e-mails do Firebase). O oobCode nunca vai para log.
export const emailDoCodigo = (oobCode: string) => verifyPasswordResetCode(auth, oobCode)
export const definirSenhaNova = (oobCode: string, senha: string) => confirmPasswordReset(auth, oobCode, senha)
export const aplicarCodigo = (oobCode: string) => applyActionCode(auth, oobCode)

// Troca de e-mail: confirma a senha e manda o link para o e-mail NOVO. A troca só acontece
// quando a pessoa clica no link (até lá o login continua com o e-mail antigo).
export async function reautenticar(senhaAtual: string) {
  const user = auth.currentUser
  if (!user?.email) throw new Error('Sem login')
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, senhaAtual))
  return user
}

// Senha fraca (SenhaSegura.tsx): logo depois de entrar troca direto; login antigo dá auth/requires-recent-login
// e a tela pede a senha atual (`atual`) para conferir antes.
export async function trocarSenha(nova: string, atual?: string) {
  const user = atual ? await reautenticar(atual) : auth.currentUser
  if (!user) throw new Error('Sem login')
  await updatePassword(user, nova)
}

export async function alterarEmail(senhaAtual: string, novoEmail: string) {
  const user = await reautenticar(senhaAtual)
  await verifyBeforeUpdateEmail(user, novoEmail)
}

// ---------- verificação em 2 etapas (TOTP) ----------

// Login: o Firebase lança auth/multi-factor-auth-required; o resolver guarda o fator do coach.
export const resolverMfa = (e: FirebaseError) => getMultiFactorResolver(auth, e as never)

export function confirmarLoginTotp(resolver: MultiFactorResolver, codigo: string) {
  const hint = resolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID)
  if (!hint) throw new Error('Sem fator TOTP')
  return resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, codigo))
}

export const temTotp = () =>
  !!auth.currentUser &&
  multiFactor(auth.currentUser).enrolledFactors.some((f) => f.factorId === TotpMultiFactorGenerator.FACTOR_ID)

export async function iniciarTotp() {
  const user = auth.currentUser
  if (!user) throw new Error('Sem login')
  // O Firebase exige e-mail confirmado; recarrega para pegar a confirmação feita pelo link.
  await user.reload()
  if (!user.emailVerified) {
    await sendEmailVerification(user)
    throw new FirebaseError('auth/unverified-email', 'E-mail não confirmado')
  }
  await user.getIdToken(true)
  const secret = await TotpMultiFactorGenerator.generateSecret(await multiFactor(user).getSession())
  return { secret, uri: secret.generateQrCodeUrl(user.email ?? '', marca.nome) }
}

export async function ativarTotp(secret: TotpSecret, codigo: string) {
  const user = auth.currentUser
  if (!user) throw new Error('Sem login')
  await multiFactor(user).enroll(TotpMultiFactorGenerator.assertionForEnrollment(secret, codigo), 'Google Authenticator')
}

// Depois da confirmação (e de entrar de novo), copia o e-mail do login para o perfil.
// Só coaches (a regra reserva o e-mail ao coach). Não precisa de await: se falhar, tenta na próxima vez.
export function sincronizarEmail(uid: string, perfilEmail: string) {
  const email = auth.currentUser?.email
  if (email && email !== perfilEmail) updateDoc(doc(db, 'usuarios', uid), { email }).catch(() => {})
}

// Perfil exatamente como a regra exige: aluno aguardando (ou 'demo' com demoAte, só com a promo aberta), sem pagoAte.
const perfilCadastro = (nome: string, email: string, demo = false) => ({
  papel: 'aluno',
  status: demo ? 'demo' : 'aguardando',
  ...(demo && { demoAte: demoAteDe(new Date()) }),
  nome,
  email: email.toLowerCase(), // o da regra: igual ao do login
  criadoEm: serverTimestamp(),
  privacidadeEm: serverTimestamp(), // a tela só chama depois do aceite
  privacidadeVersao: VERSAO_PRIVACIDADE,
})

export async function cadastrar(nome: string, email: string, senha: string) {
  // A tela já confere; aqui é a última barreira antes do Firebase (o servidor também exige, ver senha-minima).
  if (problemaSenha(senha)) throw new FirebaseError('auth/weak-password', problemaSenha(senha))
  email = email.trim()
  const { user } = await createUserWithEmailAndPassword(auth, email, senha)
  // Promo da demo grátis aberta (config/demo, lida do servidor já logado)? Nasce 'demo' por 30 dias. Sem promo, erro ou
  // regra recusando (promo fechou agora): cai no fluxo de sempre, 'aguardando'.
  const demo = promoAberta(await lerPromoDemo(), new Date())
  const ref = doc(db, 'usuarios', user.uid)
  if (demo) {
    try {
      await setDoc(ref, perfilCadastro(nome, user.email ?? email, true))
      return user
    } catch (e) {
      if ((e as FirebaseError)?.code !== 'permission-denied') throw e
    }
  }
  await setDoc(ref, perfilCadastro(nome, user.email ?? email))
  return user
}

// ---------- demo grátis (fase 1b) ----------

// Promoção do projeto: config/demo. Sempre do servidor (cache velho abriria/fecharia a promo errada). Sem doc ou erro = null (fechada).
export const lerPromoDemo = () =>
  getDocFromServer(doc(db, 'config', 'demo')).then((d) => (d.exists() ? (d.data() as PromoDemo) : null), () => null)

// Coach liga/desliga. `ate` = YYYY-MM-DD (fim do dia em São Paulo) ou vazio = sem data. whatsapp = só dígitos ou vazio.
export const salvarPromoDemo = (p: { aberta: boolean; ate: string; whatsapp: string }) =>
  setDoc(doc(db, 'config', 'demo'), {
    aberta: p.aberta,
    ...(p.ate && { ate: Timestamp.fromDate(fimDoDiaSaoPaulo(p.ate)) }),
    ...(p.whatsapp && { whatsapp: p.whatsapp }),
  })

// O próprio lead grava UM treino demo (id fixo; a regra só deixa criar, com status demo e dentro do prazo).
export const criarMesoDemo = (uid: string, meso: Meso) =>
  setDoc(doc(db, 'mesos', mesoDemoId(uid)), { nome: 'Treino demo', ...mesoParaDoc(meso), alunoId: uid, origem: 'demo', criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() })

// Login sem perfil (sumiu): recria como aguardando. Transação = sempre no servidor, nunca fila offline,
// e nunca por cima de um perfil que já exista (erro "ja-existe").
export function pedirAcesso(nome: string) {
  const u = auth.currentUser
  if (!u?.email) return Promise.reject(new Error('sem-email'))
  const ref = doc(db, 'usuarios', u.uid)
  return runTransaction(db, async (tx) => {
    if ((await tx.get(ref)).exists()) throw new Error('ja-existe')
    tx.set(ref, perfilCadastro(nome, u.email!))
  })
}

// Antes de sair, espera as gravações pendentes chegarem ao servidor (ex.: o cadastro recém-feito);
// trocar de usuário com escrita na fila a deixaria presa. Sem confirmação em 5 s,
// mantém a sessão e os dados para tentar novamente com internet.
// Reentrante: toques repetidos reaproveitam a mesma saída.
let saindo: Promise<void> | null = null
export function sair() {
  saindo ??= (async () => {
    // Vídeo ainda sendo enviado (#253): a pessoa decide; sair apaga o vídeo deste aparelho.
    const videos = await enviosNoAparelho().catch(() => 0)
    if (videos && !confirm('Há vídeo ainda sendo enviado. Sair apaga esse vídeo deste aparelho. Sair mesmo assim?')) throw new Error('saída cancelada')
    await descartarEnviosAoSair().catch(() => {})
    try {
      await sincronizarAntesDeSair(() => waitForPendingWrites(db))
    } catch (erro) {
      alert('Ainda há dados para sincronizar. Conecte-se à internet e tente sair novamente. Suas cargas continuam salvas neste aparelho.')
      throw erro
    }
    // Este aparelho para de receber os avisos de quem saiu (precisa do login ainda válido; desiste em 2 s).
    await Promise.race([desinscreverAvisos(), new Promise((r) => setTimeout(r, 2000))])
    try {
      Object.keys(localStorage).filter((k) => k.startsWith(CHAVE_RASCUNHO)).forEach((k) => localStorage.removeItem(k)) // rascunho de saúde não fica no aparelho
    } catch {
      /* sem armazenamento */
    }
    esquecerEtapa() // etapa do treino em foco (só tela): não passa para quem entrar depois
    try {
      await apagarCacheAoSair()
      await signOut(auth)
      concluirSaida()
    } catch (erro) {
      alert('Não foi possível limpar os dados deste aparelho. Feche as outras abas do app e tente sair novamente. A página será recarregada.')
      reabrirAposFalha()
      throw erro
    }
  })().finally(() => {
    saindo = null
  })
  return saindo
}

// Exercício cadastrado pelo coach (exerciciosProprios/{id}); dados de validarProprio em catalogoProprio.ts.
// Só cria (o nome é a identidade no histórico: não se renomeia) ou apaga. Sem await (offline).
export const gravarProprio = (id: string, dados: Record<string, unknown>) => setDoc(doc(db, 'exerciciosProprios', id), { ...dados, em: serverTimestamp() })
export const apagarProprio = (id: string) => deleteDoc(doc(db, 'exerciciosProprios', id))
// Corrige equipamento, lateralidade e carga de um próprio já cadastrado (o resto fica travado nas regras).
export const atualizarProprio = (id: string, campos: { equipamento: string; lateralidade: string; carga: string }) =>
  updateDoc(doc(db, 'exerciciosProprios', id), { ...campos, em: serverTimestamp() })

// Correção do coach sobre um exercício do catálogo base (ajustesCatalogo/{id}); vale para todos os alunos.
// Regrava o documento inteiro: campo que voltou ao padrão sai. Sem await (offline).
export const gravarAjusteCatalogo = (id: string, campos: Record<string, string>) =>
  setDoc(doc(db, 'ajustesCatalogo', id), { ...campos, por: (auth.currentUser?.displayName || 'Coach').slice(0, 80), em: serverTimestamp() })
export const apagarAjusteCatalogo = (id: string) => deleteDoc(doc(db, 'ajustesCatalogo', id))

// Máquina do catálogo do coach (maquinas/{id}); dados de validarMaquina em maquinas.ts. Editar regrava o documento
// inteiro (setDoc sem merge): campo que saiu do cadastro (ex.: trocou de kg para nível) não fica para trás.
export const gravarMaquina = (id: string, dados: Record<string, unknown>) => setDoc(doc(db, 'maquinas', id), { ...dados, em: serverTimestamp() })
// Cadastro antigo sem identidade opaca (#261): ganha uma só quando o coach o escolhe para um treino (ação explícita,
// nunca ao abrir a tela). Transação: se outra tela já deu uma ref, usa aquela; as regras recusam trocar uma que existe.
// Sem internet a transação falha e nada é escolhido.
export const garantirRefMaquina = (id: string, nova: string) =>
  runTransaction(db, async (tx) => {
    const r = doc(db, 'maquinas', id)
    const d = await tx.get(r)
    if (!d.exists()) throw new Error('máquina removida')
    const atual = d.data().ref
    if (typeof atual === 'string' && atual) return atual
    tx.update(r, { ref: nova, em: serverTimestamp() })
    return nova
  })
export const apagarMaquina = (id: string) => deleteDoc(doc(db, 'maquinas', id))

// Academias (academias/{id}, só coach): dados de validarAcademia em academias.ts.
// Em transação: só resolve com o servidor confirmando; recusa ou falta de internet rejeitam sem deixar academia local.
// Editar nome/filial/observação não mexe no arquivamento: vale o que está no servidor, não o da tela.
export function gravarAcademia(id: string, dados: Record<string, unknown>) {
  const ref = doc(db, 'academias', id)
  return runTransaction(db, async (tx) => {
    const arquivada = (await tx.get(ref)).data()?.arquivada === true
    const { arquivada: _, ...campos } = dados
    tx.set(ref, { ...campos, ...(arquivada ? { arquivada: true } : {}), em: serverTimestamp() })
  })
}
// Arquivar e reativar mudam só o status: não desfazem uma edição de nome feita em outro aparelho.
export const arquivarAcademia = (id: string, arquivada: boolean) => {
  const ref = doc(db, 'academias', id)
  return runTransaction(db, async (tx) => {
    if (!(await tx.get(ref)).exists()) throw new Error(ACADEMIA_MUDOU)
    tx.update(ref, { arquivada: arquivada ? true : deleteField(), em: serverTimestamp() })
  })
}
export const apagarAcademia = (id: string) => deleteDoc(doc(db, 'academias', id))
// Ação explícita do coach: uma academia por local antigo e `academiaId` nas máquinas dele. Cadastro sem `ref` ganha uma
// (as regras exigem `ref` em toda gravação de máquina). `dados` ausente = academia que já existe. Um lote só: ou tudo, ou nada.
export function criarAcademiasDosLocais(grupos: { id: string; dados?: Record<string, unknown>; maquinas: { id: string; ref?: string }[] }[]) {
  const lote = writeBatch(db)
  for (const g of grupos) {
    if (g.dados) lote.set(doc(db, 'academias', g.id), { ...g.dados, em: serverTimestamp() })
    for (const m of g.maquinas) lote.update(doc(db, 'maquinas', m.id), { academiaId: g.id, ...(m.ref ? {} : { ref: novaRef() }), em: serverTimestamp() })
  }
  return lote.commit()
}

// Depois de salvar uma proposta do agente: se o aluno tem academia, completa só os slots sem máquina que têm exatamente
// 1 máquina nela (nada é removido nem escolhido), pela mesma transação e proteção do passado da academia (#527/#533 A1).
// Precisa do servidor (offline falha e o chamador só avisa).
// Devolve quantos exercícios ficaram com mais de uma máquina (o coach escolhe no editor) e o bloqueio, se nada gravou.
export async function associarMaquinasDaProposta(mesoId: string): Promise<{ pendentes: number; bloqueio?: string }> {
  const alunoId = (await getDocFromServer(doc(db, 'mesos', mesoId))).data()?.alunoId
  if (typeof alunoId !== 'string') return { pendentes: 0 }
  const academiaId = (await getDocFromServer(doc(db, 'usuarios', alunoId))).data()?.academiaId
  if (typeof academiaId !== 'string') return { pendentes: 0 }
  const maquinas = (await getDocsFromServer(collection(db, 'maquinas'))).docs.map((x) => deDocMaquina({ ...(x.data() as DocMaquina), id: x.id }))
  let pendentes = 0
  const r = await aplicarAcademiaNoMeso(mesoId, alunoId, academiaId, (original, registros) => {
    const plano = planoDeMaquinas(original, academiaId, maquinas, {}, true)
    pendentes = plano.escolher.length
    // Ciclo encerrado: não há semana que possa receber máquina; gravar só mexeria na divisão à toa.
    if (contextoDoMeso(original, new Date()).estado === 'depois') return { meso: original }
    return protegerPassado(original, plano.meso, registros, new Date())
  })
  return { pendentes, ...('bloqueio' in r && { bloqueio: r.bloqueio }) }
}

// Máquinas da principal num treino já salvo. Uma transação lê perfil, treino e TODOS os registros possíveis dele (o id é
// previsível, inclusive os que ainda não existem): se qualquer um mudar antes de gravar (edição, treino iniciado,
// principal trocada), o Firestore recusa e `ajustar` roda de novo com o estado novo. Sem internet, nada é gravado.
export function aplicarAcademiaNoMeso(mesoId: string, alunoId: string, academiaId: string, ajustar: (original: Meso, registros: RegistroDoc[]) => Protecao | Promise<Protecao>) {
  const ref = doc(db, 'mesos', mesoId)
  return runTransaction(db, async (tx) => {
    const [perfil, d] = await Promise.all([tx.get(doc(db, 'usuarios', alunoId)), tx.get(ref)])
    if (perfil.data()?.academiaId !== academiaId) throw new Error(ACADEMIA_MUDOU)
    const dados = d.data() as (MesoDoc & { alunoId: string; nome: string }) | undefined
    const original = dados?.alunoId === alunoId ? docParaMesoSeguro(dados) : null
    if (!original) return { bloqueio: 'O treino mudou ou não pode ser lido.' }
    const ids = Array.from({ length: original.semanas }, (_, w) => Array.from({ length: original.frequencia }, (_, t) => registroId(mesoId, w + 1, t + 1))).flat()
    const registros = (await Promise.all(ids.map((id) => tx.get(doc(db, 'registros', id))))).flatMap((r) => (r.exists() ? [r.data() as RegistroDoc] : []))
    const r = await ajustar(original, registros)
    if ('meso' in r && JSON.stringify(r.meso) !== JSON.stringify(original)) tx.update(ref, camposDeEdicao(dados!.nome, r.meso))
    return r
  })
}

// #527/#533 A1: "Aplicar" dos Alertas. A tela lê só 14 dias de registros e pode vir do cache, então a gravação relê no
// servidor o meso e TODOS os registros possíveis dele (mesma transação de cima). `visto` = o meso sobre o qual a
// sugestão foi montada: se o servidor tiver outro, nada é gravado. Sem internet rejeita, sem gravar.
export const TREINO_MUDOU = 'O treino mudou ou não pode ser lido. Atualize a tela e confira de novo.'

export function aplicarSugestaoNoMeso(mesoId: string, alunoId: string, visto: Meso, ajustar: (original: Meso, registros: RegistroDoc[]) => Protecao | Promise<Protecao>) {
  const ref = doc(db, 'mesos', mesoId)
  // Chaves em ordem: o Firestore devolve os mapas em outra ordem.
  const estavel = (v: unknown) =>
    JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))
  return runTransaction(db, async (tx): Promise<Protecao> => {
    const dados = (await tx.get(ref)).data() as (MesoDoc & { alunoId: string; nome: string }) | undefined
    const original = dados?.alunoId === alunoId ? docParaMesoSeguro(dados) : null
    if (!original || estavel(original) !== estavel(visto)) return { bloqueio: TREINO_MUDOU }
    const ids = Array.from({ length: original.semanas }, (_, w) => Array.from({ length: original.frequencia }, (_, t) => registroId(mesoId, w + 1, t + 1))).flat()
    const registros = (await Promise.all(ids.map((id) => tx.get(doc(db, 'registros', id))))).flatMap((r) => (r.exists() ? [r.data() as RegistroDoc] : []))
    const r = await ajustar(original, registros)
    // O aviso "treino adaptado" do aluno sai junto: ou os dois, ou nenhum.
    if ('meso' in r) tx.update(ref, { ...camposDeEdicao(dados!.nome, r.meso), adaptadoEm: serverTimestamp() })
    return r
  })
}

// Vínculos do aluno (#530). Vincular soma a nova e a principal que está no servidor (cadastro antigo não a tem na lista).
// A academia entra na mesma transação: arquivada em outro aparelho (ou inexistente) não ganha vínculo novo.
export const ACADEMIA_INDISPONIVEL = 'academia-indisponivel'
export function vincularAcademia(uid: string, id: string) {
  const ref = doc(db, 'usuarios', uid)
  return runTransaction(db, async (tx) => {
    const atual = (await tx.get(ref)).data() as Usuario | undefined
    if (!atual || atual.papel !== 'aluno') throw new Error(ACADEMIA_MUDOU)
    const ids = vinculosAluno(atual)
    // Uma solicitação repetida não cria vínculo e continua idempotente mesmo se o aluno foi arquivado.
    if (ids.includes(id)) return
    const academia = await tx.get(doc(db, 'academias', id))
    if (!academia.exists() || academia.data().arquivada === true) throw new Error(ACADEMIA_INDISPONIVEL)
    if (atual.status === 'arquivado' || ids.length >= LIMITES_ACADEMIA.porAluno) throw new Error(ACADEMIA_MUDOU)
    tx.update(ref, { academiaIds: arrayUnion(...[atual.academiaId, id].filter((x): x is string => !!x)) })
  })
}
// Desvincular e trocar a principal leem o perfil no servidor (transação): a tela pode estar atrasada em relação a outro
// aparelho. Sem internet rejeitam, sem gravar nada.
export const ACADEMIA_MUDOU = 'academia-mudou'
export function desvincularAcademia(uid: string, id: string) {
  const ref = doc(db, 'usuarios', uid)
  return runTransaction(db, async (tx) => {
    const d = await tx.get(ref)
    tx.update(ref, { academiaIds: arrayRemove(id), ...(d.data()?.academiaId === id ? { academiaId: deleteField() } : {}) })
  })
}
// `id` null = sem principal, mantendo os vínculos. `vista` = principal que a tela mostrava: se o servidor tiver outra, ou
// `id` já tiver sido desvinculada, rejeita com ACADEMIA_MUDOU. As máquinas dos treinos são aplicadas à parte (salvarMeso).
export function definirAcademiaPrincipal(uid: string, id: string | null, vista: string | undefined) {
  const ref = doc(db, 'usuarios', uid)
  return runTransaction(db, async (tx) => {
    const atual = (await tx.get(ref)).data() as { academiaId?: string; academiaIds?: string[] } | undefined
    if (!atual) throw new Error(ACADEMIA_MUDOU)
    const principal = atual.academiaId
    // Repetir a mesma escolha (toque duplo, nova tentativa) não é conflito.
    if (principal === (id ?? undefined)) return
    if (principal !== vista || (id && !vinculosAluno(atual).includes(id))) throw new Error(ACADEMIA_MUDOU)
    const ids = [principal, id].filter((x): x is string => !!x)
    tx.update(ref, { academiaId: id ?? deleteField(), ...(ids.length ? { academiaIds: arrayUnion(...ids) } : {}) })
  })
}
