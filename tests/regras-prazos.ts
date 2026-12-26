// Regras da ATIVAÇÃO dos prazos de vídeo (#275). NÃO publicadas: `firestore.rules` continua sem elas, e só os testes
// aplicam estes trechos por cima. Se `firestore.rules` mudar nesses pontos, o teste para e avisa.
import { readFileSync } from 'node:fs'

const FUNCOES = String.raw`    // Identidade técnica que publica a orientação (#275): hoje só o emulador a cria. A claim só sai pela Admin SDK (como o
    // mfaDispensado). Só lê um documento por vez (midias/mesos) e só faz as duas atualizações abaixo.
    function servicoMidia() {
      return request.auth != null && request.auth.uid == 'servico-midia' && request.auth.token.get('servicoMidia', false) == true;
    }
    function cicloValido(m) {
      return m.inicio is string && m.inicio.matches('[0-9]{4}-[0-9]{2}-[0-9]{2}') && m.semanas is int && m.semanas >= 1 && m.semanas <= 52;
    }
    // Fim do último dia planejado em São Paulo (UTC−3); mesma regra de push/src/prazos.ts.
    function fimDoCiclo(m) {
      let p = m.inicio.split('-');
      return timestamp.date(int(p[0]), int(p[1]), int(p[2])) + duration.value(7 * m.semanas, 'd') + duration.value(3, 'h');
    }
    function cicloAberto(d) {
      let m = get(/databases/$(database)/documents/mesos/$(d.sessao.mesoId)).data;
      return m.alunoId == d.alunoId && cicloValido(m) && request.time < fimDoCiclo(m);
    }
    // A primeira resposta só entra no mesmo lote que publica a orientação (prontoEm == request.time).
    function respostaNoLote(oid, eid, e) {
      let o = getAfter(/databases/$(database)/documents/midias/$(oid)).data;
      return o.tipo == 'orientacao' && o.respondeA == eid && o.status == 'pronto' && o.prontoEm == request.time
        && o.alunoId == e.alunoId && o.exercicioId == e.exercicioId;
    }
`

const TECNICO = String.raw`      allow get: if servicoMidia();
      allow update: if servicoMidia() && resource.data.tipo == 'orientacao' && resource.data.status == 'enviando'
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'prontoEm'])
        && request.resource.data.status == 'pronto' && request.resource.data.prontoEm == request.time
        && cicloAberto(resource.data);
      allow update: if servicoMidia() && resource.data.tipo == 'execucao' && resource.data.status == 'pronto'
        && !('primeiraRespostaId' in resource.data) && request.time < resource.data.prontoEm + duration.value(60, 'd')
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['primeiraRespostaId', 'primeiraRespostaEm', 'respondida'])
        && request.resource.data.respondida == true && request.resource.data.primeiraRespostaEm == request.time
        && respostaNoLote(request.resource.data.primeiraRespostaId, id, resource.data);
`

const COACH_HOJE = String.raw`      // Coach: marcações e "respondida" na execução do aluno.
      allow update: if isCoach() && resource.data.tipo == 'execucao'
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['marcas', 'respondida', 'respondidaEm'])
        && marcasValidas(request.resource.data) && request.resource.data.respondida is bool
        && (!('respondidaEm' in request.resource.data) || request.resource.data.respondidaEm == request.time
          || request.resource.data.respondidaEm == resource.data.get('respondidaEm', null));
`

const COACH = String.raw`      // Coach: marcações e "respondida" na execução do aluno. Não desmarca nem regrava a data; com a primeira resposta
      // registrada, "respondida" não é mais dele.
      allow update: if isCoach() && resource.data.tipo == 'execucao'
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['marcas', 'respondida', 'respondidaEm'])
        && marcasValidas(request.resource.data) && request.resource.data.respondida is bool
        && (request.resource.data.respondida == resource.data.get('respondida', false)
          || (request.resource.data.respondida == true && !('primeiraRespostaId' in resource.data)))
        && (!('respondidaEm' in request.resource.data)
          || request.resource.data.respondidaEm == resource.data.get('respondidaEm', null)
          || (!('respondidaEm' in resource.data) && request.resource.data.respondidaEm == request.time));
`

function trocar(texto: string, de: string, para: string) {
  if (texto.split(de).length !== 2) throw new Error(`firestore.rules mudou; confira o trecho: ${de.trim().slice(0, 80)}`)
  return texto.replace(de, () => para)
}

export function regrasComPrazos(): string {
  let r = readFileSync('firestore.rules', 'utf8')
  const meso = "      allow read: if isCoach() || (own(resource.data) && liberado() && semPausaParq());\n      allow write: if isCoach();\n"
  r = trocar(r, meso, meso.replace('      allow write', '      allow get: if servicoMidia(); // prazo da orientação\n      allow write'))
  const midias = '    match /midias/{id} {\n      allow read: if isCoach() || (liberado() && resource.data.alunoId == request.auth.uid);\n'
  r = trocar(r, midias, FUNCOES + midias + TECNICO)
  return trocar(r, COACH_HOJE, COACH)
}
