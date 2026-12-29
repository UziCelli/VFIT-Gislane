// Banner para alunos no iPhone/iPad: o atalho na Tela de Início é opcional, mas o Safari pode apagar dados de
// sites parados e só o atalho recebe avisos.
// Montado no topo do app do aluno (src/features/aluno/AlunoApp.tsx).
const iOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true

export default function AvisoIOS() {
  if (!iOS() || standalone()) return null
  return (
    <div className="border-b border-amber-700 bg-amber-950/50 px-3 py-2 text-center text-sm text-amber-200">
      Opcional: na Tela de Início, o iPhone guarda melhor seus treinos ·{' '}
      <a href="/instalar" className="underline">
        Como adicionar
      </a>
    </div>
  )
}

export { AvisoIOS }
