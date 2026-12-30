// Etapa escolhida no treino em foco (#171): só preferência de tela, numa chave deste aparelho, para sobreviver a
// recarregar. Guarda o treino (uid|meso|semana|treino) e os slotIds; nada de carga, nome ou saúde. Sem armazenamento,
// vale só a memória.
const CHAVE = 'forca-etapa-treino'
export type EtapaSalva = { chave: string; slots: string[] }

export function lerEtapa(chave: string): EtapaSalva | null {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as EtapaSalva | null
    return s?.chave === chave && Array.isArray(s.slots) ? s : null
  } catch {
    return null
  }
}

export function guardarEtapa(chave: string, slots: string[]) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ chave, slots }))
  } catch {
    /* sem armazenamento */
  }
}

// Com `chave`, só apaga se for desse treino (abrir um concluído não apaga a escolha de outro). Sem ela, apaga tudo.
export function esquecerEtapa(chave?: string) {
  try {
    if (!chave || lerEtapa(chave)) localStorage.removeItem(CHAVE)
  } catch {
    /* sem armazenamento */
  }
}
