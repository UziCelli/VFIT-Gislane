import { collection, query, where } from 'firebase/firestore'
import { useMemo } from 'react'
import { lerAnamnese, maisRecente, motivoAnamnese, pausadoSaude, ultimaAnotacao, type Anamnese } from '../../lib/anamnese'
import { pausadoAvisoMedico } from '../../lib/demo'
import { docParaMesoSeguro, type MesoSalvo } from '../../lib/conversores'
import { db } from '../../lib/firebase'
import { useLista } from '../../lib/hooks'

// Situação da anamnese do aluno: a versão que vale, se precisa responder e se trava o "Iniciar treino".
// Trava só a primeira resposta (quem nunca respondeu); `pausado` = sim grave sem liberação do coach; `pausadoDemo` = QUALQUER sim no PAR-Q sem liberação (lead da demo); `confirmado` = anamnese e mesos vindos do servidor (cache ou gravação pendente não autoriza a montar o treino demo); sem leitura confiável (erro/carregando) nunca trava.
export function useAnamnese(uid: string) {
  const a = useLista<object>(useMemo(() => query(collection(db, 'anamneses'), where('alunoId', '==', uid)), [uid]))
  const docs = useMemo(() => a.dados.map((d) => lerAnamnese(d.id, d)).filter((x): x is Anamnese => !!x), [a.dados])
  // Com a pausa por saúde (sim grave sem liberação) a regra nega a leitura de mesos: não se inscreve, senão o erro de permissão
  // esconderia a tela de pausa. Ao liberar (liberadoEm gravado), a consulta passa a existir e inscreve do zero.
  const pausaSaude = !a.erro && pausadoSaude(docs)
  const m = useLista<MesoSalvo>(useMemo(() => (pausaSaude ? null : query(collection(db, 'mesos'), where('alunoId', '==', uid))), [uid, pausaSaude]))
  const carregando = a.carregando || m.carregando
  const ok = !carregando && !a.erro
  const motivo = useMemo(() => (ok ? motivoAnamnese(docs, m.dados.flatMap((x) => docParaMesoSeguro(x) ?? []), new Date()) : null), [ok, docs, m.dados])
  return { carregando, ultima: maisRecente(docs), anotacao: ultimaAnotacao(docs), motivo, travar: motivo === 'primeira', pausado: pausaSaude, pausadoDemo: !a.erro && pausadoAvisoMedico(docs), erro: !!a.erro || !!m.erro, confirmado: ok && !a.cache && !a.pendente && !m.cache, semAnamnese: ok && docs.length === 0, temMeso: m.dados.length > 0 }
}
