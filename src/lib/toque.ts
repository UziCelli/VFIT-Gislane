// Puxar para recarregar: só o iPhone/iPad precisa segurar o toque (preventDefault) para o elástico não brigar com o
// indicador. No Android o elástico já está desligado no index.css; lá o ouvinte fica passivo e a rolagem não espera o JS (16/12/2026).
export const precisaSegurar = (ua: string, plataforma = '', toques = 0) =>
  /iPhone|iPad|iPod/.test(ua) || (plataforma === 'MacIntel' && toques > 1)
