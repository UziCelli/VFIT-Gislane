// Regras da ATIVAÇÃO dos prazos de vídeo (#275), não publicadas (tests/regras-prazos.ts). Só com o emulador: `npm run test:rules`.
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { regrasComPrazos } from './regras-prazos';

let env: RulesTestEnvironment;
const DIA = 24 * 60 * 60 * 1000;
const contexto = (uid: string, token: object = {}) => env.authenticatedContext(uid, token as never);
const db = (uid: string) => contexto(uid, uid === 'coach' ? { firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } } : {}).firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-prazos', firestore: { rules: regrasComPrazos(), host: '127.0.0.1', port: 8080 } });
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore() as unknown as Firestore;
    await setDoc(doc(f, 'usuarios', 'coach'), { papel: 'coach', nome: 'Coach', email: 'c@x.com', status: 'ativo' });
    await setDoc(doc(f, 'usuarios', 'ana'), { papel: 'aluno', nome: 'Ana', email: 'a@x.com', status: 'ativo', pagoAte: Timestamp.fromMillis(Date.now() + 30 * DIA) });
  });
});
afterAll(async () => env.cleanup());

// Prazos dos vídeos (#275): publicação pela identidade técnica FICTÍCIA (só emulador). Imita o :commit do Worker.
describe('midias: publicação pela identidade técnica', () => {
  const ORI = 'OriAbCdEfGhIjKlMnOp1';
  const ORI2 = 'OriAbCdEfGhIjKlMnOp2';
  const EXEC = 'ExeAbCdEfGhIjKlMnOp1';
  const tecnico = () => contexto('servico-midia', { servicoMidia: true }).firestore() as unknown as Firestore;
  const em = (dbx: Firestore, id: string) => doc(dbx, 'midias', id);
  // "Hoje" em São Paulo, para não depender da hora em que o teste roda.
  const hojeSP = (dias = 0) => new Date(Date.now() - 3 * 3600_000 + dias * DIA).toISOString().slice(0, 10);
  const semRegras = (caminho: string, id: string, dados: object) =>
    env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, caminho, id), dados));
  const base = (extra: object = {}) => ({
    alunoId: 'ana', autor: 'ana', tipo: 'execucao', exercicioId: 'supino', exercicio: 'Supino', sessao: { mesoId: 'mc', semana: 1, treino: 1 },
    status: 'pronto', bytes: 1000, mime: 'video/mp4', duracaoS: 12, respondida: false, em: Timestamp.now(), prontoEm: Timestamp.now(), ...extra,
  });
  const ori = (id: string, extra: Record<string, unknown> = {}) => {
    const { respondida: _r, prontoEm: _p, ...b } = base({ autor: 'coach', tipo: 'orientacao', status: 'enviando', respondeA: EXEC, ...extra }) as Record<string, unknown>;
    return semRegras('midias', id, b);
  };
  const cenario = async (meso: object = { alunoId: 'ana', inicio: hojeSP(-7), semanas: 3 }) => {
    await semRegras('mesos', 'mc', meso);
    await semRegras('midias', EXEC, base());
    await ori(ORI);
    await ori(ORI2);
  };
  const publicar = (id: string, exec: string | null = EXEC, dbx = tecnico()) => {
    const b = writeBatch(dbx);
    b.update(em(dbx, id), { status: 'pronto', prontoEm: serverTimestamp() });
    if (exec) b.update(em(dbx, exec), { primeiraRespostaId: id, primeiraRespostaEm: serverTimestamp(), respondida: true });
    return b.commit();
  };

  it('publica orientação e primeira resposta no mesmo lote; a segunda só sai sem vínculo', async () => {
    await cenario();
    await assertSucceeds(publicar(ORI));
    await assertFails(publicar(ORI2));
    await assertSucceeds(publicar(ORI2, null));
  });

  it('dois lotes ao mesmo tempo: exatamente um é a primeira resposta', async () => {
    await cenario();
    const r = await Promise.allSettled([publicar(ORI), publicar(ORI2)]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
  });

  it('a execução não muda sem a orientação no mesmo lote, nem com respondeA de outra', async () => {
    await cenario();
    const marca = { primeiraRespostaId: ORI, primeiraRespostaEm: serverTimestamp(), respondida: true };
    await assertFails(updateDoc(em(tecnico(), EXEC), marca));
    await assertSucceeds(publicar(ORI, null));
    await assertFails(updateDoc(em(tecnico(), EXEC), marca)); // publicada antes, em outro lote
    await ori(ORI2, { respondeA: 'OutraExecucao0000000' });
    await assertFails(publicar(ORI2));
    await ori(ORI2, { exercicioId: 'remada' });
    await assertFails(publicar(ORI2));
  });

  it('ciclo encerrado, sem data ou de outro aluno não publica', async () => {
    for (const meso of [
      { alunoId: 'ana', inicio: hojeSP(-7), semanas: 1 }, // último dia foi ontem em São Paulo
      { alunoId: 'ana', semanas: 3 },
      { alunoId: 'ana', inicio: hojeSP() },
      { alunoId: 'ana', inicio: hojeSP(), semanas: 53 },
      { alunoId: 'bia', inicio: hojeSP(), semanas: 3 },
    ]) {
      await cenario(meso);
      await assertFails(publicar(ORI, null));
    }
    await cenario({ alunoId: 'ana', inicio: hojeSP(-6), semanas: 1 }); // hoje é o último dia
    await assertSucceeds(publicar(ORI, null));
  });

  it('resposta depois de 60 dias não marca a execução', async () => {
    await cenario();
    await semRegras('midias', EXEC, base({ prontoEm: Timestamp.fromMillis(Date.now() - 61 * DIA) }));
    await assertFails(publicar(ORI));
    await assertSucceeds(publicar(ORI, null));
  });

  it('a primeira resposta é imutável; o coach não desmarca nem regrava a data', async () => {
    await cenario();
    await assertSucceeds(publicar(ORI));
    const outra = { primeiraRespostaId: ORI2, primeiraRespostaEm: serverTimestamp() };
    for (const dbx of [tecnico(), db('coach'), db('ana')]) await assertFails(updateDoc(em(dbx, EXEC), outra));
    await assertFails(updateDoc(em(db('coach'), EXEC), { primeiraRespostaId: deleteField() }));
    await assertFails(updateDoc(em(db('coach'), EXEC), { respondida: false }));
    await assertSucceeds(updateDoc(em(db('coach'), EXEC), { marcas: [] }));

    await cenario();
    await assertSucceeds(updateDoc(em(db('coach'), EXEC), { respondida: true, respondidaEm: serverTimestamp() }));
    await assertFails(updateDoc(em(db('coach'), EXEC), { respondida: true, respondidaEm: serverTimestamp() }));
    await assertFails(updateDoc(em(db('coach'), EXEC), { respondida: false }));
  });

  it('a identidade técnica só lê um documento por vez e só publica; sem a claim ou com outro uid, nada', async () => {
    await cenario();
    await assertSucceeds(getDoc(em(tecnico(), EXEC)));
    await assertSucceeds(getDoc(doc(tecnico(), 'mesos', 'mc')));
    await assertFails(getDocs(collection(tecnico(), 'midias')));
    await assertFails(getDocs(collection(tecnico(), 'mesos')));
    await assertFails(setDoc(em(tecnico(), 'NovoAbCdEfGhIjKlMnOp'), base()));
    await assertFails(deleteDoc(em(tecnico(), EXEC)));
    await assertFails(updateDoc(doc(tecnico(), 'mesos', 'mc'), { semanas: 8 }));
    await assertFails(getDoc(doc(tecnico(), 'usuarios', 'ana')));
    for (const [uid, claims] of [['servico-midia', {}], ['outro-servico', { servicoMidia: true }]] as const) {
      const dbx = contexto(uid, claims).firestore() as unknown as Firestore;
      await assertFails(getDoc(em(dbx, EXEC)));
      await assertFails(publicar(ORI, null, dbx));
    }
  });
});
