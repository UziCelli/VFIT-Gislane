// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { CampoNumero } from './ui'

describe('CampoNumero', () => {
  it('mantém a fração automática ao focar e sair sem editar', async () => {
    const elemento = document.createElement('div')
    document.body.appendChild(elemento)
    const raiz = createRoot(elemento)
    const confirmar = vi.fn()
    await act(async () => raiz.render(<CampoNumero rotulo="S5" valor={54.3} min={0} max={100} onConfirmar={confirmar} />))
    const campo = elemento.querySelector('input')!
    await act(async () => { campo.focus(); campo.blur() })
    expect(campo.value).toBe('54.3')
    expect(confirmar).not.toHaveBeenCalled()
    await act(async () => raiz.unmount())
    elemento.remove()
  })
})
