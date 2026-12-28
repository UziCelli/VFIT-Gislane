// Janela de segurança da reposição (docs/plano-reposicao-rollout.md, "Reverter"): as regras atuais em que NADA da agenda de
// reposição é apagado, salvo na exclusão LGPD, e nenhuma marcação muda de tipo. Só imprime o texto; não publica.
//   node tools/regras-janela.mjs > /tmp/firestore.janela.rules
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const SO_LGPD = "allow delete: if isCoach() && exists(/databases/$(database)/documents/exclusoes/$(resource.data.alunoId));"

const TROCAS = [['desmarcacoes', 'delete', SO_LGPD], ['reposicoes', 'delete', SO_LGPD], ['desmarcacoes', 'update', 'allow update: if false;']]

export function regrasDaJanela(regras) {
  for (const [col, verbo, nova] of TROCAS) {
    const bloco = regras.indexOf(`match /${col}/{id} {`)
    const ini = regras.indexOf(`allow ${verbo}:`, bloco)
    const fim = regras.indexOf(';', ini) + 1
    const proximo = regras.indexOf('match /', bloco + 1)
    if (bloco < 0 || ini < 0 || fim <= ini || (proximo >= 0 && ini > proximo)) throw new Error(`regra de ${verbo} de ${col} não encontrada`)
    regras = regras.slice(0, ini) + nova + regras.slice(fim)
  }
  return regras
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.stdout.write(regrasDaJanela(readFileSync('firestore.rules', 'utf8')))
