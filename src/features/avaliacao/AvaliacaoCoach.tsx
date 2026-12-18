import { doc } from 'firebase/firestore'
import { useId, useMemo, useState } from 'react'
import { diaSP, type Usuario } from '../../lib/acesso'
import { apagarAvaliacao, novaAvaliacaoId, recolherAvaliacao, salvarAvaliacao, salvarPerfilFisico } from '../../lib/acoes'
import {
  BIO, cicloDaAvaliacao, DOBRAS, FAIXA, lerAvaliacao, LIPEDEMA, PERIMETROS, relatorioAvaliacao,
  efetiva, etmDoAluno, idadeNaData, resultado, type Avaliacao as Av, type AvaliacaoForm, type Lipedema,
} from '../../lib/avaliacao'
import { linkEmail, linkWhatsApp, primeiroNome } from '../../lib/contato'
import { db } from '../../lib/firebase'
import { historicoExercicios } from '../../lib/evolucao'
import { useDoc } from '../../lib/hooks'
import { relatorioCiclo } from '../../lib/relatorio'
import { ir, trocarRota } from '../../rota'
import { Aviso, Botao, campoBase, Centro, flash } from '../../ui'
import { BotaoVoltar } from '../../voltar'
import { useDadosAluno } from '../relatorio/useDadosAluno'
import Avaliacao, { BotaoPdfAvaliacao } from './Avaliacao'
import { useAvaliacoesDoAluno } from './AvaliacoesCoach'
import OscilacoesCoach from './OscilacoesCoach'
import { EQUACOES, escolherEquacao, type EquacaoId } from '../../lib/equacoesDobras'
import { avaliarPonto, MAX_MEDIDAS, MIN_PARES, TOLERANCIA } from '../../lib/etm'
import { IcCheck } from '../../icones'
import { useDores } from '../fisio/useDores'

const botaoLink = 'grid min-h-11 flex-1 place-items-center rounded-lg bg-slate-800 px-3 py-2 text-center text-sm font-semibold text-slate-100 hover:bg-slate-700'
type Faixa = readonly [number, number]
type Textos = Record<string, string>

const num = (s: string | undefined) => {
  const t = (s ?? '').trim().replace(',', '.')
  return t === '' ? undefined : Number(t)
}
const fora = (s: string | undefined, [min, max]: Faixa) => {
  const x = num(s)
  return x !== undefined && !(x >= min && x <= max)
}
const txt = (x: number | undefined) => (x == null ? '' : String(x).replace('.', ','))
const hoje = () => new Date(diaSP(Date.now()) * 86_400_000).toISOString().slice(0, 10)

// `trava`: botão redondo "OK" que trava o campo para não mudar sem querer (só na tela, não grava nada); tocar de novo reabre.
// `vale`: medida que entra no valor do ponto (as 2 mais próximas, quando há 3 ou mais). `ponto`: nome do ponto para leitor de tela.
type Trava = { on: boolean; alternar: () => void }
const Num = ({ rotulo, v, onChange, ruim, trava, vale, ponto }: { rotulo: string; v: string; onChange: (s: string) => void; ruim: boolean; trava?: Trava; vale?: boolean; ponto?: string }) => {
  const id = useId()
  const preso = !!trava?.on
  const podeTravar = !!trava && v.trim() !== '' && !ruim
  return (
    <div className="flex min-w-0 flex-col gap-1 text-sm">
      <span className={`min-w-0 ${vale ? 'font-semibold text-emerald-300' : 'text-slate-400'}`}>
        <label htmlFor={id}>
          {ponto && <span className="sr-only">{ponto}, </span>}
          {rotulo}
        </label>
        {/* Fora do rótulo: o nome do campo não muda; o leitor de tela ouve "média da 1ª e 3ª" no aviso do ponto. */}
        {vale && <span aria-hidden="true"> · vale</span>}
      </span>
      <div className="relative min-w-0">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={v}
          readOnly={preso}
          aria-invalid={ruim}
          onChange={(e) => onChange(e.target.value)}
          className={`${ruim ? 'rounded-lg border border-red-500 bg-slate-950 text-base text-slate-100' : campoBase} ${preso ? 'border-slate-800 bg-slate-900 text-slate-300' : ''} ${vale && !ruim ? 'border-emerald-500/70' : ''} min-h-11 w-full min-w-0 px-3 py-2 outline-none focus:border-marca-500 ${trava ? 'pr-11' : ''}`}
        />
        {podeTravar && (
          // Alvo de toque de 44 px: o círculo é menor, a área clicável (before) cobre a altura do campo.
          <button
            type="button"
            aria-pressed={preso}
            aria-label={preso ? `Reabrir ${ponto ? `${ponto}, ` : ''}${rotulo}` : `Confirmar ${ponto ? `${ponto}, ` : ''}${rotulo}`}
            onClick={trava!.alternar}
            className={`absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-full border text-[11px] font-bold before:absolute before:-inset-1.5 before:content-[''] ${preso ? 'border-marca-400 bg-marca-500 text-white' : 'border-slate-600 bg-slate-800 text-slate-200'}`}
          >
            {preso ? <IcCheck className="size-4" /> : 'OK'}
          </button>
        )}
      </div>
    </div>
  )
}

export default function AvaliacaoCoach({ uid, id: idRota }: { uid: string; id: string }) {
  const [idNovo] = useState(novaAvaliacaoId)
  const aluno = useDoc<Usuario>(useMemo(() => doc(db, 'usuarios', uid), [uid]))
  const criando = idRota === 'nova'
  const id = criando ? idNovo : idRota
  const atual = useDoc<object>(useMemo(() => (criando ? null : doc(db, 'avaliacoes', idRota)), [criando, idRota]))
  const outras = useAvaliacoesDoAluno(uid)
  const dados = useDadosAluno(uid)
  const ficha = atual.dados ? lerAvaliacao(id, atual.dados) : null
  const achou = criando || (!!ficha && ficha.alunoId === uid)
  return (
    <main className="mx-auto max-w-md px-4 py-4 lg:max-w-3xl">
      <BotaoVoltar para={`/aluno/${uid}/avaliacoes`} />
      {aluno.carregando || atual.carregando || outras.carregando || dados.carregando ? (
        <Centro>Carregando…</Centro>
      ) : !achou || !aluno.dados ? (
        <p className="py-6 text-center text-slate-400">Avaliação não encontrada.</p>
      ) : (
        <Editor uid={uid} id={id} aluno={aluno.dados} ficha={criando ? null : ficha} outras={outras.dados} dados={dados} />
      )}
    </main>
  )
}

function Editor({ uid, id, aluno, ficha, outras, dados }: { uid: string; id: string; aluno: Usuario; ficha: Av | null; outras: Av[]; dados: ReturnType<typeof useDadosAluno> }) {
  const cargas = useMemo(() => historicoExercicios(dados.mesos, dados.registros), [dados.mesos, dados.registros])
  const dores = useDores(uid)
  const base = ficha ?? outras[0] // nova: sexo vem da avaliação mais recente; nascimento e altura, do perfil do aluno
  const [inicial] = useState<Textos>(() => ({
    data: ficha?.data ?? hoje(),
    sexo: base?.sexo ?? '',
    nascimento: aluno.nascimento ?? '',
    peso: ficha ? txt(ficha.pesoKg) : txt(aluno.pesoKg),
    altura: txt(ficha ? (ficha.alturaCm ?? aluno.alturaCm) : (aluno.alturaCm ?? base?.alturaCm)),
    comentario: ficha?.comentario ?? '',
    ...Object.fromEntries([
      ...PERIMETROS.map((p) => ['p_' + p.id, txt(ficha?.perimetros[p.id])]),
      ...DOBRAS.map((d) => ['d_' + d.id, txt(ficha?.dobras[d.id])]),
      ...PERIMETROS.map((p) => ['p2_' + p.id, txt(ficha?.perimetros2?.[p.id])]),
      ...DOBRAS.map((d) => ['d2_' + d.id, txt(ficha?.dobras2?.[d.id])]),
      ...PERIMETROS.flatMap((p) => [['p3_' + p.id, txt(ficha?.perimetros3?.[p.id])], ['p4_' + p.id, txt(ficha?.perimetros4?.[p.id])]]),
      ...DOBRAS.flatMap((d) => [['d3_' + d.id, txt(ficha?.dobras3?.[d.id])], ['d4_' + d.id, txt(ficha?.dobras4?.[d.id])]]),
      ...BIO.map((b) => ['b_' + b.id, txt(ficha?.bio[b.id])]),
    ]),
  }))
  const [v, setV] = useState<Textos>(inicial)
  const [lipedema, setLipedema] = useState<Lipedema[]>(base?.lipedema ?? [])
  // Medidas repetidas (2ª a 4ª): ligada se a avaliação já tem alguma, ou se a anterior usou (sem isso, salvar apagaria a 3ª/4ª).
  const [duplo, setDuplo] = useState(() => !!(base?.dobras2 || base?.perimetros2 || base?.dobras3 || base?.perimetros3 || base?.dobras4 || base?.perimetros4))
  const [equacao, setEquacao] = useState<EquacaoId | ''>(ficha?.equacao ?? base?.equacao ?? '')
  const [existe, setExiste] = useState(!!ficha)
  const [liberado, setLiberado] = useState(!!ficha?.liberado)
  // Trocar a rota remonta a tela: a mensagem do 1º salvar atravessa pelo `flash`.
  const [msg, setMsg] = useState(() => {
    const t = flash.texto
    flash.texto = ''
    return t
  })
  const [apagando, setApagando] = useState(false)
  // Campos de medida travados pelo "OK" (só na tela).
  const [travado, setTravado] = useState<Record<string, boolean>>({})
  const set = (k: string) => (s: string) => setV((x) => ({ ...x, [k]: s }))

  const faixas: [string, Faixa][] = [
    ['peso', FAIXA.peso], ['altura', FAIXA.altura],
    ...PERIMETROS.map((p): [string, Faixa] => ['p_' + p.id, FAIXA.perimetro]),
    ...DOBRAS.map((d): [string, Faixa] => ['d_' + d.id, FAIXA.dobra]),
    ...PERIMETROS.map((p): [string, Faixa] => ['p2_' + p.id, FAIXA.perimetro]),
    ...DOBRAS.map((d): [string, Faixa] => ['d2_' + d.id, FAIXA.dobra]),
    ...PERIMETROS.flatMap((p): [string, Faixa][] => [['p3_' + p.id, FAIXA.perimetro], ['p4_' + p.id, FAIXA.perimetro]]),
    ...DOBRAS.flatMap((d): [string, Faixa][] => [['d3_' + d.id, FAIXA.dobra], ['d4_' + d.id, FAIXA.dobra]]),
    ...BIO.map((b): [string, Faixa] => ['b_' + b.id, [0.1, b.max]]),
  ]
  const ruim = (k: string) => {
    const f = faixas.find(([n]) => n === k)
    if (k === 'nascimento') return v.nascimento !== '' && idadeNaData(v.nascimento, v.data) == null
    return !!f && fora(v[k], f[1])
  }
  // Idade na data da avaliação: calculada do nascimento. Sem nascimento, avaliação antiga mantém a idade que já tinha.
  const idade = v.nascimento ? idadeNaData(v.nascimento, v.data) : ficha?.idade
  const pega = <T extends readonly { id: string }[]>(pre: string, defs: T) =>
    Object.fromEntries(defs.flatMap((d) => (num(v[pre + d.id]) == null ? [] : [[d.id, num(v[pre + d.id])!]])))
  const valido = /^\d{4}-\d{2}-\d{2}$/.test(v.data) && num(v.peso) != null && !ruim('nascimento') && !faixas.some(([k]) => ruim(k))
  const form: AvaliacaoForm | null = valido
    ? {
        alunoId: uid,
        data: v.data,
        pesoKg: num(v.peso)!,
        alturaCm: num(v.altura),
        sexo: v.sexo === 'M' || v.sexo === 'F' ? v.sexo : undefined,
        idade,
        perimetros: pega('p_', PERIMETROS),
        dobras: pega('d_', DOBRAS),
        ...(duplo && Object.keys(pega('p2_', PERIMETROS)).length ? { perimetros2: pega('p2_', PERIMETROS) } : {}),
        ...(duplo && Object.keys(pega('d2_', DOBRAS)).length ? { dobras2: pega('d2_', DOBRAS) } : {}),
        ...(duplo && Object.keys(pega('p3_', PERIMETROS)).length ? { perimetros3: pega('p3_', PERIMETROS) } : {}),
        ...(duplo && Object.keys(pega('d3_', DOBRAS)).length ? { dobras3: pega('d3_', DOBRAS) } : {}),
        ...(duplo && Object.keys(pega('p4_', PERIMETROS)).length ? { perimetros4: pega('p4_', PERIMETROS) } : {}),
        ...(duplo && Object.keys(pega('d4_', DOBRAS)).length ? { dobras4: pega('d4_', DOBRAS) } : {}),
        ...(equacao ? { equacao } : {}),
        bio: pega('b_', BIO),
        lipedema,
        comentario: v.comentario,
      }
    : null

  const cicloId = form ? cicloDaAvaliacao(dados.mesos, form.data) : null
  // Memo: sem ele, cada número digitado na ficha recalculava o ciclo inteiro.
  const ciclo = useMemo(() => (cicloId ? relatorioCiclo(dados.mesos, dados.registros, cicloId, new Date()) : null), [cicloId, dados.mesos, dados.registros])
  const r = form ? relatorioAvaliacao([...outras.filter((a) => a.id !== id), { ...form, id, liberado }], id, ciclo, cargas) : null

  // Não espera o servidor (offline a promessa só resolve na volta da internet): o estado vem do que o aparelho já sabe.
  const rodar = (p: Promise<void>, ok: string) => {
    setMsg(ok)
    p.catch(() => setMsg('Não foi possível salvar. Confira a internet e tente de novo.'))
  }
  const gravar = (lib: boolean, ok: string) => {
    if (!form) return
    // Nascimento e altura novos ou corrigidos viram o padrão do aluno nas próximas avaliações.
    const perfil = {
      ...(v.nascimento && v.nascimento !== aluno.nascimento ? { nascimento: v.nascimento } : {}),
      // Altura: só se o coach mudou o campo (ou o perfil ainda não tem). Reabrir uma avaliação antiga traz a altura daquela
      // data; salvar só o comentário não pode trocar o padrão do aluno pela altura histórica.
      ...(form.alturaCm != null && form.alturaCm !== aluno.alturaCm && (aluno.alturaCm == null || v.altura !== inicial.altura) ? { alturaCm: form.alturaCm } : {}),
    }
    rodar(Promise.all([salvarAvaliacao(id, form, lib), ...(Object.keys(perfil).length ? [salvarPerfilFisico(uid, perfil)] : [])]).then(() => undefined), ok)
    setLiberado(lib)
    if (!existe) {
      setExiste(true)
      flash.texto = ok
      trocarRota(`/aluno/${uid}/avaliacao/${id}`)
    }
  }
  const aviso = `Oi, ${primeiroNome(aluno.nome)}! Sua avaliação física está pronta no app. Abra o Início para ver.`
  // Medidas de um ponto ('p' perímetro, 'd' dobra): campos da 1ª à 4ª. Só as válidas entram no alerta; sem a 1ª, nada.
  const chaves = (l: 'p' | 'd', id: string) => [`${l}_${id}`, `${l}2_${id}`, `${l}3_${id}`, `${l}4_${id}`].slice(0, MAX_MEDIDAS)
  const situacao = (l: 'p' | 'd', id: string) => {
    const ks = chaves(l, id)
    const ok = (k: string) => num(v[k]) != null && !ruim(k)
    const ms = duplo && ok(ks[0]!) ? ks.flatMap((k, i) => (ok(k) ? [{ k, i, x: num(v[k])! }] : [])) : []
    return { ks, ms, p: avaliarPonto(ms.map((m) => m.x), l === 'p' ? 'perimetro' : 'dobra') }
  }
  const trava = (k: string): Trava => ({ on: !!travado[k], alternar: () => setTravado((t) => ({ ...t, [k]: !t[k] })) })
  const ordinal = (i: number) => `${i + 1}ª`
  // Um ponto com "Medir 2 vezes": 1ª e 2ª lado a lado; com erro alto, a próxima medida abre logo abaixo, até a 4ª.
  // O alerta fica no próprio ponto (borda âmbar só quando pede ação); nada bloqueia o salvar.
  const ponto = (l: 'p' | 'd', i: { id: string; rotulo: string }, un: string) => {
    const { ks, ms, p } = situacao(l, i.id)
    const tol = TOLERANCIA[l === 'p' ? 'perimetro' : 'dobra']
    const visivel = (j: number) => j < 2 || (v[ks[j]!] ?? '').trim() !== '' || (!!p?.pede && j <= p.n)
    const valem = p && p.n >= 3 ? p.usadas.map((u) => ms[u]!.k) : []
    const alerta = !!p && !p.dentro
    return (
      <div key={i.id} className={`col-span-2 -mx-2 space-y-2 rounded-xl border px-2 py-2 ${alerta ? 'border-amber-500/50 bg-amber-500/5' : 'border-transparent'}`}>
        <div className="grid grid-cols-2 gap-3">
          {ks.map((k, j) =>
            visivel(j) ? (
              <Num
                key={k}
                rotulo={j === 0 ? `${i.rotulo} (1ª)` : `${ordinal(j)} medida`}
                ponto={j === 0 ? undefined : i.rotulo}
                v={v[k] ?? ''}
                onChange={set(k)}
                ruim={ruim(k)}
                trava={trava(k)}
                vale={valem.includes(k)}
              />
            ) : null,
          )}
        </div>
        {p && (
          <p aria-live="polite" className={alerta ? 'text-sm text-amber-300' : 'text-xs text-slate-400'}>
            {p.pede
              ? `Erro alto: ${p.pct.toLocaleString('pt-BR')}% (até ${tol}%). Meça a ${ordinal(p.n)}.`
              : !p.dentro
                ? `Sem par confiável. Vale o par mais próximo: ${txt(p.valor)} ${un}.`
                : p.n >= 3
                  ? `Vale ${txt(p.valor)} ${un}: média da ${ordinal(ms[p.usadas[0]]!.i)} e ${ordinal(ms[p.usadas[1]]!.i)}.`
                  : null}
          </p>
        )}
      </div>
    )
  }
  // `med`: seção de medidas (perímetro ou dobra), com o "OK" de travar e, com "Medir 2 vezes", um bloco por ponto.
  const secao = (titulo: string, itens: { id: string; rotulo: string }[], pre: string, med?: { l: 'p' | 'd'; un: string }) => (
    <fieldset className="space-y-2">
      <legend className="mb-2 font-semibold">{titulo}</legend>
      <div className="grid grid-cols-2 gap-3">
        {itens.map((i) =>
          duplo && med ? (
            ponto(med.l, i, med.un)
          ) : (
            <Num key={i.id} rotulo={i.rotulo} v={v[pre + i.id]} onChange={set(pre + i.id)} ruim={ruim(pre + i.id)} trava={med ? trava(pre + i.id) : undefined} />
          ),
        )}
      </div>
    </fieldset>
  )
  // Equação automática (o que o app escolheria sem a chave) e ETM do aluno com esta avaliação.
  const auto = form?.sexo && form.idade != null ? escolherEquacao({ sexo: form.sexo, idade: form.idade, dobras: efetiva({ ...form, id, liberado }).dobras, imc: resultado({ ...form, id, liberado }).imc }) : null
  const erro = form ? etmDoAluno([...outras.filter((a) => a.id !== id), { ...form, id, liberado }]) : null
  // Resumo no fim: pontos que ainda pedem medida ou ficaram sem par confiável (o alerta detalhado está em cada ponto).
  const pendentes = [
    ...PERIMETROS.map((p) => ({ rotulo: p.rotulo, s: situacao('p', p.id).p })),
    ...DOBRAS.map((d) => ({ rotulo: d.rotulo, s: situacao('d', d.id).p })),
  ].filter((x) => x.s && !x.s.dentro)
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <h1 className="font-semibold">Avaliação física de {aluno.nome}</h1>
        <div className="grid grid-cols-2 gap-3">
          {/* A data nativa do iOS pode ser mais larga que meia coluna. */}
          <label className="col-span-2 flex min-w-0 flex-col gap-1 text-sm">
            <span className="text-slate-400">Data</span>
            <input type="date" value={v.data} onChange={(e) => set('data')(e.target.value)} className={`${campoBase} min-h-11 w-full min-w-0 max-w-full px-3 py-2 outline-none focus:border-marca-500`} />
          </label>
          {/* Nascimento logo abaixo da data: a idade mostrada depende das duas. Linha inteira pelo seletor nativo do iOS. */}
          <div className="col-span-2 flex min-w-0 flex-col gap-1 text-sm">
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-slate-400">Data de nascimento</span>
              <input type="date" value={v.nascimento} max={v.data} aria-invalid={ruim('nascimento')} aria-describedby="idade-avaliacao" onChange={(e) => set('nascimento')(e.target.value)} className={`${ruim('nascimento') ? 'rounded-lg border border-red-500 bg-slate-950 text-base text-slate-100' : campoBase} min-h-11 w-full min-w-0 max-w-full px-3 py-2 outline-none focus:border-marca-500`} />
            </label>
            <span id="idade-avaliacao" aria-live="polite" className={`text-xs ${ruim('nascimento') ? 'text-red-300' : 'text-slate-400'}`}>
              {ruim('nascimento') ? 'Data fora do aceito (10 a 100 anos na data da avaliação).'
                : idade != null ? <>Idade na avaliação: <b className="font-semibold text-slate-100">{idade} anos</b>{v.nascimento === aluno.nascimento ? ' · do perfil do aluno' : ''}</>
                : 'Informe uma vez: fica salva no perfil do aluno.'}
            </span>
          </div>
          <label className="col-span-2 flex min-w-0 flex-col gap-1 text-sm">
            <span className="text-slate-400">Sexo</span>
            <select value={v.sexo} onChange={(e) => set('sexo')(e.target.value)} className={`${campoBase} min-h-11 w-full min-w-0 px-3 py-2 outline-none focus:border-marca-500`}>
              <option value="">Não informado</option>
              <option value="M">Masculino</option>
              <option value="F">Feminino</option>
            </select>
          </label>
          <Num rotulo="Peso (kg)" v={v.peso} onChange={set('peso')} ruim={ruim('peso')} />
          <Num rotulo="Altura (cm)" v={v.altura} onChange={set('altura')} ruim={ruim('altura')} />
        </div>
        <fieldset className="space-y-1">
          <legend className="sr-only">Lipedema</legend>
          {LIPEDEMA.map((l) => (
            <label key={l.id} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={lipedema.includes(l.id)}
                onChange={(e) => setLipedema((x) => (e.target.checked ? [...x, l.id] : x.filter((i) => i !== l.id)))}
                className="size-6 shrink-0 accent-marca-500"
              />
              {l.rotulo}
            </label>
          ))}
        </fieldset>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={duplo} onChange={(e) => setDuplo(e.target.checked)} className="size-6 shrink-0 accent-marca-500" />
          Medir 2 vezes cada ponto (calcula o ETM; com erro alto, pede a 3ª)
        </label>
        {secao('Perímetros (cm)', [...PERIMETROS], 'p_', { l: 'p', un: 'cm' })}
        {secao('Dobras cutâneas (mm, lado direito)', [...DOBRAS], 'd_', { l: 'd', un: 'mm' })}
        <label className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="text-slate-400">Equação do % de gordura</span>
          <select value={equacao} onChange={(e) => setEquacao(e.target.value as EquacaoId | '')} className={`${campoBase} min-h-11 w-full min-w-0 px-3 py-2 outline-none focus:border-marca-500`}>
            <option value="">Automática{auto ? `: ${EQUACOES[auto.eq].curto} (${auto.motivo})` : ''}</option>
            {(Object.keys(EQUACOES) as EquacaoId[]).map((k) => (
              <option key={k} value={k}>{EQUACOES[k].nome}</option>
            ))}
          </select>
          <span className="text-xs text-slate-400">{EQUACOES[(equacao || auto?.eq || 'jp7') as EquacaoId].populacao}.</span>
        </label>
        {(pendentes.length > 0 || erro?.dobra || erro?.perimetro) && (
          <div className="space-y-1 rounded-xl border border-slate-800 p-3 text-sm">
            <p className="font-semibold">Erro técnico de medição (ETM)</p>
            {([['Dobras', erro?.dobra, TOLERANCIA.dobra], ['Perímetros', erro?.perimetro, TOLERANCIA.perimetro]] as const).map(([nome, e, tol]) =>
              e ? (
                <p key={nome} className={e.dentro ? 'text-slate-300' : 'text-amber-300'}>
                  {nome}: {e.pct.toLocaleString('pt-BR')}% ({e.n} {e.n === 1 ? 'par' : 'pares'}; tolerância até {tol}%){e.n < MIN_PARES ? ' · ainda poucos pares para ajustar os limites' : ''}
                </p>
              ) : null,
            )}
            {pendentes.length > 0 && (
              <p className="text-amber-300">Erro alto em {pendentes.map((x) => x.rotulo).join(' · ')}. Veja o aviso em cada ponto.</p>
            )}
          </div>
        )}
        {secao('Bioimpedância', BIO.map((b) => ({ id: b.id, rotulo: `${b.rotulo}${b.un ? ` (${b.un})` : ''}` })), 'b_')}
      </section>

      {r ? <Avaliacao r={r} aluno={aluno.nome} comentario={v.comentario} /> : <p className="text-sm text-slate-400">Preencha a data e o peso (dentro das faixas) para ver o resultado.</p>}
      {r && <OscilacoesCoach atual={r.atual} ant={outras.filter((a) => a.id !== id && a.data < r.atual.data).sort((a, b) => a.data.localeCompare(b.data)).at(-1) ?? null} todas={[...outras.filter((a) => a.id !== id), { ...form!, id, liberado }]} cargas={cargas} dores={dores.todos} />}

      <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <label className="block text-sm font-semibold" htmlFor="recado-avaliacao">Seu recado para o aluno</label>
        <textarea
          id="recado-avaliacao"
          value={v.comentario}
          maxLength={3000}
          rows={4}
          onChange={(e) => set('comentario')(e.target.value)}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-base text-slate-100 outline-none focus:border-marca-500"
        />
        {aluno.presencial ? (
          <>
            <p className="text-sm text-slate-400">Aluno sem app: envie o PDF.</p>
            <Botao tipo="primario" className="w-full" disabled={!form} onClick={() => gravar(false, 'Salvo.')}>Salvar</Botao>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-400">{liberado ? 'O aluno já está vendo esta avaliação.' : 'O aluno só vê depois que você liberar.'}</p>
            <div className="flex flex-wrap gap-2">
              {liberado ? (
                <>
                  <Botao tipo="primario" className="flex-1" disabled={!form} onClick={() => gravar(true, 'Avaliação atualizada.')}>Atualizar</Botao>
                  <Botao className="flex-1" onClick={() => { rodar(recolherAvaliacao(id), 'Avaliação recolhida: o aluno não vê mais.'); setLiberado(false) }}>Recolher</Botao>
                </>
              ) : (
                <>
                  <Botao className="flex-1" disabled={!form} onClick={() => gravar(false, 'Rascunho salvo.')}>Salvar rascunho</Botao>
                  <Botao tipo="primario" className="flex-1" disabled={!form} onClick={() => gravar(true, 'Liberada para o aluno.')}>Liberar para o aluno</Botao>
                </>
              )}
            </div>
          </>
        )}
        {msg && <p role="status" className="text-sm text-green-400">{msg}</p>}
        {liberado && !aluno.presencial && (
          <div className="flex flex-wrap gap-2">
            <a href={linkWhatsApp(aviso)} target="_blank" rel="noreferrer" className={botaoLink}>Avisar no WhatsApp</a>
            {aluno.email && <a href={linkEmail(aluno.email, 'Sua avaliação física', aviso)} className={botaoLink}>Avisar por e-mail</a>}
          </div>
        )}
        {r && <BotaoPdfAvaliacao r={r} aluno={aluno.nome} comentario={v.comentario} />}
        {existe &&
          (apagando ? (
            <div className="space-y-2 border-t border-slate-800 pt-3">
              <Aviso>Tem certeza que quer apagar esta avaliação? Não dá para desfazer.</Aviso>
              <div className="flex flex-wrap gap-2">
                <Botao
                  tipo="perigo"
                  onClick={() => {
                    apagarAvaliacao(id).catch(() => setMsg('Não foi possível apagar. Confira a internet e tente de novo.'))
                    ir(`/aluno/${uid}/avaliacoes`)
                  }}
                >
                  Sim, apagar
                </Botao>
                <Botao onClick={() => setApagando(false)}>Cancelar</Botao>
              </div>
            </div>
          ) : (
            <Botao tipo="alerta" className="w-full" onClick={() => setApagando(true)}>Apagar avaliação</Botao>
          ))}
      </section>
    </div>
  )
}
