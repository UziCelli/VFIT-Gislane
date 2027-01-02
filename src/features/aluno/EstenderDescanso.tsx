import { useState } from 'react'
import { mmss, TETO_DESCANSO_S, useContagemDescanso, type ContagemDescanso } from '../../lib/descanso'
import { Botao } from '../../ui'

// +15 s / +30 s da faixa do descanso (#594, chave VITE_TREINO_2027). O resultado é anunciado uma vez por toque,
// nunca a cada segundo; no teto do aviso (15 min) o botão desabilita.
export default function EstenderDescanso({ contagem, ciclo, estender }: { contagem: ContagemDescanso; ciclo: number; estender: (s: 15 | 30) => number | null }) {
  const restante = useContagemDescanso(contagem)
  const [aviso, setAviso] = useState({ ciclo: -1, texto: '' })
  return (
    <>
      {([15, 30] as const).map((s) => (
        <Botao
          key={s}
          aria-label={`Mais ${s} segundos de descanso`}
          className="min-w-11 !px-3 tabular-nums"
          disabled={restante + s > TETO_DESCANSO_S}
          onClick={() => {
            const falta = estender(s)
            if (falta != null) setAviso({ ciclo, texto: `Mais ${s} s. Faltam ${mmss(falta)}.` })
          }}
        >
          +{s} s
        </Botao>
      ))}
      <span role="status" className="sr-only">{aviso.ciclo === ciclo ? aviso.texto : ''}</span>
    </>
  )
}
