import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ATUALIZACOES } from '../../data/atualizacoes'
import { historicoPara } from '../../lib/atualizacoes'
import { BuscarAtualizacao, ListaAtualizacoes, VersaoEmUso } from './SobreApp'

describe('Conta → Sobre o app', () => {
  it('mostra a versão em uso pelo identificador embutido, sem depender da rede', () => {
    const html = renderToStaticMarkup(<VersaoEmUso emUso="2026-12-11 22:30" disponivel={null} />)
    expect(html).toContain('Versão em uso')
    expect(html).toContain('11/12/2026 19:30')
    expect(html).not.toContain('Disponível')
  })

  it('build mais nova vira "Disponível" sem trocar a em uso', () => {
    const html = renderToStaticMarkup(<VersaoEmUso emUso="2026-12-11 22:30" disponivel="2026-12-12 13:00" />)
    expect(html).toContain('11/12/2026 19:30')
    expect(html).toContain('Disponível: 12/12/2026 10:00')
  })

  it('sem identificador válido: "Versão indisponível"', () => {
    const html = renderToStaticMarkup(<VersaoEmUso emUso="" disponivel="2026-12-12 13:00" />)
    expect(html).toContain('Versão indisponível')
    expect(html).not.toContain('Disponível:')
  })

  it('coach vê onde clicar; aluno só o que afeta o uso dele', () => {
    const coach = renderToStaticMarkup(<ListaAtualizacoes itens={historicoPara(ATUALIZACOES, 'coach', 'gislane', '')} />)
    const aluno = renderToStaticMarkup(<ListaAtualizacoes itens={historicoPara(ATUALIZACOES, 'aluno', 'gislane', '')} />)
    expect(coach).toContain('Alunos com notificações')
    expect(coach).toContain('Onde:')
    expect(aluno).toContain('Treino segue ao trocar de aba')
    expect(aluno).not.toContain('Alunos com notificações')
    expect(aluno).not.toContain('Onde:')
    expect(aluno).not.toContain('Feedbacks')
  })
})

describe('Conta → Sobre o app → Buscar atualização', () => {
  it('mostra o botão para coach e aluno', () => {
    expect(renderToStaticMarkup(<BuscarAtualizacao papel="coach" />)).toContain('Buscar atualização')
    expect(renderToStaticMarkup(<BuscarAtualizacao papel="aluno" />)).toContain('Buscar atualização')
  })
})
