// Janela de segurança da reposição (docs/plano-reposicao-rollout.md, "Reverter"): as regras atuais em que NADA da agenda de
// reposição é apagado, salvo na exclusão LGPD. Só imprime o texto; não publica.
//   node tools/regras-janela.mjs > /tmp/firestore.janela.rules
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const SO_LGPD = "allow delete: if isCoach() && exists(/databases/$(database)/documents/exclusoes/$(resource.data.alunoId));"

export function regrasDaJanela(regras) {
  for (const col of ['desmarcacoes', 'reposicoes']) {
    const bloco = regras.indexOf(`match /${col}/{id} {`)
    const ini = regras.indexOf('allow delete:', bloco)
    const fim = regras.indexOf(';', ini) + 1
    const proximo = regras.indexOf('match /', bloco + 1)
    if (bloco < 0 || ini < 0 || fim <= ini || (proximo >= 0 && ini > proximo)) throw new Error(`regra de delete de ${col} não encontrada`)
    regras = regras.slice(0, ini) + SO_LGPD + regras.slice(fim)
  }
  return regras
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.stdout.write(regrasDaJanela(readFileSync('firestore.rules', 'utf8')))
