// Testes das regras do Firestore. Rodam só com o emulador: `npm run test:rules`.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mesoParaDoc } from '../src/lib/conversores';
import { gerarTreinoDemo } from '../src/lib/demoTreino';
import { apagarReposicao, desfazerRepetida, trocarMarcacao, OrigemReposta, reporCredito, reporNaOrigem } from '../src/lib/reporAula';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { arrayRemove, arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  FieldPath,
  increment,
  doc,
  getDoc,
  getCountFromServer,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

let env: RulesTestEnvironment;

const DIA = 24 * 60 * 60 * 1000;
const futuro = Timestamp.fromMillis(Date.now() + 30 * DIA);
const passado = Timestamp.fromMillis(Date.now() - 8 * DIA); // além da tolerância de 7 dias

// ana e bia: alunas liberadas. exp: pagamento vencido. blq: bloqueada. agu: aguardando.
const usuarios: Record<string, object> = {
  coach: { papel: 'coach', nome: 'Victor', email: 'c@x.com', status: 'ativo' },
  ana: { papel: 'aluno', nome: 'Ana', email: 'a@x.com', status: 'ativo', pagoAte: futuro },
  bia: { papel: 'aluno', nome: 'Bia', email: 'b@x.com', status: 'ativo', pagoAte: futuro },
  exp: { papel: 'aluno', nome: 'Exp', email: 'e@x.com', status: 'ativo', pagoAte: passado },
  car: { papel: 'aluno', nome: 'Car', email: 'k@x.com', status: 'ativo', pagoAte: Timestamp.fromMillis(Date.now() - 3 * DIA) }, // vencida, dentro da tolerância
  blq: { papel: 'aluno', nome: 'Blq', email: 'l@x.com', status: 'bloqueado', pagoAte: futuro },
  agu: { papel: 'aluno', nome: 'Agu', email: 'g@x.com', status: 'aguardando' },
  arq: { papel: 'aluno', nome: 'Arq', email: 'q@x.com', status: 'arquivado', pagoAte: futuro },
  lead: { papel: 'aluno', nome: 'Lead', email: 'ld@x.com', status: 'demo', demoAte: futuro }, // demo grátis no prazo
  leadv: { papel: 'aluno', nome: 'Leadv', email: 'lv@x.com', status: 'demo', demoAte: Timestamp.fromMillis(Date.now() - 60_000) }, // demo vencida há 1 min
};
const ALUNOS = ['ana', 'bia', 'exp', 'car', 'blq', 'agu', 'arq'];

const registro = (aluno: string, semana = 1, treino = 1) => ({
  alunoId: aluno,
  mesoId: `m_${aluno}`,
  semana,
  treino,
  realizado: false,
  cargas: { sup: { s1: 40 } },
});

// Token de quem entrou com o 2º fator (TOTP). O coach só tem poder de coach assim.
// O tipo do pacote não conhece sign_in_second_factor, por isso o cast.
const COM_FATOR = { firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } };
const SEM_FATOR = { firebase: { sign_in_provider: 'password' } };
const fator = (uid: string) => (uid === 'coach' ? COM_FATOR : {});
const contexto = (uid: string, token: object = {}) => env.authenticatedContext(uid, token as never);

// O contexto devolve o tipo "compat"; as funções modulares aceitam em tempo de execução.
// O uid 'coach' já entra com o 2º fator.
const db = (uid?: string) =>
  (uid ? contexto(uid, fator(uid)) : env.unauthenticatedContext()).firestore() as unknown as Firestore;

const reg = (uid: string | undefined, id: string) => doc(db(uid), 'registros', id);

// Login com e-mail no token (como no app: o Auth guarda o e-mail em minúsculas).
const dbEmail = (uid: string, email: string) =>
  contexto(uid, { email, ...fator(uid) }).firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-forca',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});

afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const admin = ctx.firestore() as unknown as Firestore;
    await Promise.all([
      ...Object.entries(usuarios).map(([uid, u]) => setDoc(doc(admin, 'usuarios', uid), u)),
      ...ALUNOS.map((a) => setDoc(doc(admin, 'mesos', `m_${a}`), { alunoId: a, nome: 'Meso 1', semanas: 8, frequencia: 3 })),
      ...ALUNOS.map((a) => setDoc(doc(admin, 'registros', `m_${a}_s01_t1`), registro(a))),
    ]);
  });
});

describe('sem login', () => {
  it('não lê nem escreve nada', async () => {
    await assertFails(getDoc(doc(db(), 'usuarios', 'ana')));
    await assertFails(getDoc(doc(db(), 'mesos', 'm_ana')));
    await assertFails(getDoc(reg(undefined, 'm_ana_s01_t1')));
    await assertFails(setDoc(doc(db(), 'usuarios', 'x'), { papel: 'aluno', status: 'aguardando' }));
    await assertFails(setDoc(reg(undefined, 'm_ana_s01_t2'), registro('ana', 1, 2)));
  });
});

// 2º fator do coach: poder de coach só com login que passou pelo TOTP (ou o claim de teste
// mfaDispensado, que só a Admin SDK define e só o seed do emulador usa).
describe('2º fator do coach', () => {
  const como = (token: object) =>
    contexto('coach', token).firestore() as unknown as Firestore;
  const coachSem = () => como(SEM_FATOR);

  it('com TOTP: tudo continua permitido', async () => {
    const c = como(COM_FATOR);
    await assertSucceeds(getDoc(doc(c, 'usuarios', 'ana')));
    await assertSucceeds(setDoc(doc(c, 'mesos', 'm_novo'), { alunoId: 'ana', nome: 'M' }));
    await assertSucceeds(getDocs(collection(c, 'logs')));
  });

  it('sem 2º fator: nega ler aluno, escrever meso e ler logs', async () => {
    const c = coachSem();
    await assertFails(getDoc(doc(c, 'usuarios', 'ana')));
    await assertFails(getDocs(collection(c, 'usuarios')));
    await assertFails(setDoc(doc(c, 'mesos', 'm_novo'), { alunoId: 'ana', nome: 'M' }));
    await assertFails(getDoc(doc(c, 'mesos', 'm_ana')));
    await assertFails(getDocs(collection(c, 'logs')));
    await assertFails(getDoc(doc(c, 'registros', 'm_ana_s01_t1')));
  });

  it('sem 2º fator: ainda lê o próprio perfil (o app precisa saber o papel)', () =>
    assertSucceeds(getDoc(doc(coachSem(), 'usuarios', 'coach'))));

  it('só com mfaDispensado: permitido', async () => {
    const c = como({ ...SEM_FATOR, mfaDispensado: true });
    await assertSucceeds(getDoc(doc(c, 'usuarios', 'ana')));
    await assertSucceeds(setDoc(doc(c, 'mesos', 'm_novo'), { alunoId: 'ana', nome: 'M' }));
  });

  it('mfaDispensado diferente de true não vale', async () => {
    await assertFails(getDoc(doc(como({ ...SEM_FATOR, mfaDispensado: 'true' }), 'usuarios', 'ana')));
    await assertFails(getDoc(doc(como({ ...SEM_FATOR, mfaDispensado: false }), 'usuarios', 'ana')));
  });

  it('aluno não muda: lê o próprio treino, não lê outro aluno', async () => {
    await assertSucceeds(getDoc(doc(db('ana'), 'mesos', 'm_ana')));
    await assertFails(getDoc(doc(db('ana'), 'usuarios', 'bia')));
  });
});

describe('usuarios', () => {
  it('cada um lê o próprio documento, mesmo bloqueado, vencido ou aguardando', async () => {
    for (const uid of ALUNOS) await assertSucceeds(getDoc(doc(db(uid), 'usuarios', uid)));
  });

  it('aluno não lê outro usuário nem lista a coleção', async () => {
    await assertFails(getDoc(doc(db('ana'), 'usuarios', 'bia')));
    await assertFails(getDocs(collection(db('ana'), 'usuarios')));
  });

  it('coach consulta registros por atualizadoEm (painel)', () =>
    assertSucceeds(
      getDocs(query(collection(db('coach'), 'registros'), where('atualizadoEm', '>=', Timestamp.fromMillis(Date.now() - 14 * DIA)))),
    ));

  it('coach lê e lista todos', async () => {
    await assertSucceeds(getDoc(doc(db('coach'), 'usuarios', 'bia')));
    await assertSucceeds(getDocs(collection(db('coach'), 'usuarios')));
  });

  describe('cadastro próprio', () => {
    const novo = { papel: 'aluno', status: 'aguardando', nome: 'Novo', email: 'n@x.com', criadoEm: serverTimestamp() };
    const criar = (dados: object, id = 'novo') => setDoc(doc(dbEmail('novo', 'n@x.com'), 'usuarios', id), dados);

    it('permite aluno aguardando', () => assertSucceeds(criar(novo)));
    it('transação cria o perfil quando não existe (pedirAcesso)', () => {
      const conta = dbEmail('novo', 'n@x.com'); // uma instância só: a transação e a referência precisam ser da mesma
      return assertSucceeds(
        runTransaction(conta, async (tx) => {
          const ref = doc(conta, 'usuarios', 'novo');
          if ((await tx.get(ref)).exists()) throw new Error('ja-existe');
          tx.set(ref, novo);
        }),
      );
    });
    it('nega gravar cadastro sobre perfil existente (ativo, bloqueado, aguardando)', async () => {
      for (const [uid, email] of [['ana', 'a@x.com'], ['blq', 'l@x.com'], ['agu', 'g@x.com']])
        await assertFails(setDoc(doc(dbEmail(uid, email), 'usuarios', uid), { ...novo, email }));
    });
    it('nega papel coach', () => assertFails(criar({ ...novo, papel: 'coach' })));
    it('nega status ativo', () => assertFails(criar({ ...novo, status: 'ativo' })));
    it('nega pagoAte', () => assertFails(criar({ ...novo, pagoAte: futuro })));
    it('nega campo extra', () => assertFails(criar({ ...novo, admin: true })));
    it('nega id diferente do uid', () => assertFails(criar(novo, 'outro')));
    it('nega sem nome ou sem e-mail', async () => {
      const { nome: _n, ...semNome } = novo;
      const { email: _e, ...semEmail } = novo;
      await assertFails(criar(semNome));
      await assertFails(criar(semEmail));
    });
    it('nega nome vazio, longo demais ou não texto', async () => {
      await assertFails(criar({ ...novo, nome: '' }));
      await assertFails(criar({ ...novo, nome: 'x'.repeat(81) }));
      await assertFails(criar({ ...novo, nome: 123 }));
      await assertSucceeds(criar({ ...novo, nome: 'x'.repeat(80) }));
    });
    it('nega e-mail diferente do login', async () => {
      await assertFails(criar({ ...novo, email: 'outro@x.com' }));
      await assertFails(setDoc(doc(db('novo'), 'usuarios', 'novo'), novo)); // login sem e-mail
    });
    it('aceita privacidade (hora do servidor e versão)', () =>
      assertSucceeds(criar({ ...novo, privacidadeEm: serverTimestamp(), privacidadeVersao: '2026-10-02' })));
    it('aceita versão de privacidade com 20 caracteres', () =>
      assertSucceeds(criar({ ...novo, privacidadeEm: serverTimestamp(), privacidadeVersao: 'x'.repeat(20) })));
    it('nega privacidadeEm com data qualquer', async () => {
      await assertFails(criar({ ...novo, privacidadeEm: futuro, privacidadeVersao: '1' }));
      await assertFails(criar({ ...novo, privacidadeEm: passado, privacidadeVersao: '1' }));
    });
    it('nega versão de privacidade vazia, longa ou não texto', async () => {
      await assertFails(criar({ ...novo, privacidadeEm: serverTimestamp(), privacidadeVersao: '' }));
      await assertFails(criar({ ...novo, privacidadeEm: serverTimestamp(), privacidadeVersao: 'x'.repeat(21) }));
      await assertFails(criar({ ...novo, privacidadeEm: serverTimestamp(), privacidadeVersao: 1 }));
    });
    it('nega criadoEm com data qualquer', async () => {
      await assertFails(criar({ ...novo, criadoEm: passado }));
      await assertFails(criar({ ...novo, criadoEm: futuro }));
    });
  });

  it('nome próprio continua texto de 1 a 80 caracteres', async () => {
    const ana = doc(db('ana'), 'usuarios', 'ana');
    await assertFails(updateDoc(ana, { nome: '' }));
    await assertFails(updateDoc(ana, { nome: 'x'.repeat(81) }));
    await assertFails(updateDoc(ana, { nome: 42 }));
  });

  describe('coach e outros usuários', () => {
    it('não promove ninguém a coach', async () => {
      const c = db('coach');
      await assertFails(updateDoc(doc(c, 'usuarios', 'ana'), { papel: 'coach' }));
      await assertFails(setDoc(doc(c, 'usuarios', 'x'), { papel: 'coach', status: 'ativo', nome: 'X', email: 'x@x.com' }));
      await assertFails(setDoc(doc(c, 'usuarios', 'y'), { status: 'ativo', nome: 'Y', email: '' }));
    });
    it('continua editando aluno e o próprio perfil', async () => {
      await assertSucceeds(updateDoc(doc(db('coach'), 'usuarios', 'ana'), { status: 'bloqueado', nome: 'Ana B' }));
      await assertSucceeds(updateDoc(doc(db('coach'), 'usuarios', 'coach'), { nome: 'Victor Celli' }));
    });
    it('fora de usuarios, mesos e registros, nem o coach lê ou escreve', async () => {
      const c = db('coach');
      await assertFails(setDoc(doc(c, 'config', 'x'), { a: 1 }));
      await assertFails(getDoc(doc(c, 'config', 'x')));
      await assertFails(setDoc(doc(c, 'usuarios', 'ana', 'notas', 'n1'), { a: 1 }));
    });
  });

  it('aluno grava o próprio pesoKg (20 a 300, int ou float), sozinho ou com o nome', async () => {
    const ana = doc(db('ana'), 'usuarios', 'ana');
    await assertSucceeds(updateDoc(ana, { pesoKg: 70 }));
    await assertSucceeds(updateDoc(ana, { pesoKg: 70.5 }));
    await assertSucceeds(updateDoc(ana, { pesoKg: 20 }));
    await assertSucceeds(updateDoc(ana, { pesoKg: 300 }));
    await assertSucceeds(updateDoc(ana, { nome: 'Ana M', pesoKg: 65 }));
  });

  it('pesoKg fora da faixa ou não numérico é negado; nome segue validado junto', async () => {
    const ana = doc(db('ana'), 'usuarios', 'ana');
    await assertFails(updateDoc(ana, { pesoKg: 19.9 }));
    await assertFails(updateDoc(ana, { pesoKg: 301 }));
    await assertFails(updateDoc(ana, { pesoKg: '70' }));
    await assertFails(updateDoc(ana, { pesoKg: null }));
    await assertFails(updateDoc(ana, { nome: '', pesoKg: 70 }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'bia'), { pesoKg: 70 }));
    await assertFails(updateDoc(ana, { pesoKg: 70, status: 'bloqueado', pagoAte: Timestamp.fromMillis(Date.now() + 365 * DIA) }));
  });

  it('aluno grava o aceite da privacidade (hora do servidor + versão), sozinho ou com o nome', async () => {
    for (const uid of ['ana', 'agu', 'blq', 'exp']) {
      await assertSucceeds(updateDoc(doc(db(uid), 'usuarios', uid), { privacidadeEm: serverTimestamp(), privacidadeVersao: '2026-10' }));
    }
    await assertSucceeds(
      updateDoc(doc(db('bia'), 'usuarios', 'bia'), { nome: 'Bia M', privacidadeEm: serverTimestamp(), privacidadeVersao: 'v1' }),
    );
  });

  it('privacidade: negada com papel/status, hora forjada, versão inválida ou em outro usuário', async () => {
    const ana = doc(db('ana'), 'usuarios', 'ana');
    await assertFails(updateDoc(ana, { privacidadeEm: serverTimestamp(), privacidadeVersao: '1', papel: 'coach' }));
    await assertFails(updateDoc(ana, { privacidadeEm: serverTimestamp(), privacidadeVersao: '1', status: 'bloqueado' }));
    await assertFails(updateDoc(ana, { privacidadeEm: passado, privacidadeVersao: '1' }));
    await assertFails(updateDoc(ana, { privacidadeEm: futuro }));
    await assertFails(updateDoc(ana, { privacidadeEm: serverTimestamp(), privacidadeVersao: '' }));
    await assertFails(updateDoc(ana, { privacidadeEm: serverTimestamp(), privacidadeVersao: 'x'.repeat(21) }));
    await assertFails(updateDoc(ana, { privacidadeVersao: 5 }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'bia'), { privacidadeEm: serverTimestamp(), privacidadeVersao: '1' }));
  });

  it('aluno grava o próprio selo (só booleano), sozinho ou com o nome', async () => {
    const ana = doc(db('ana'), 'usuarios', 'ana');
    await assertSucceeds(updateDoc(ana, { selo: true }));
    await assertSucceeds(updateDoc(ana, { selo: false }));
    await assertSucceeds(updateDoc(ana, { nome: 'Ana M', selo: true }));
    await assertFails(updateDoc(ana, { selo: 'sim' }));
    await assertFails(updateDoc(ana, { selo: 1 }));
    await assertFails(updateDoc(ana, { selo: null }));
    await assertFails(updateDoc(ana, { selo: true, papel: 'coach' }));
    await assertFails(updateDoc(ana, { selo: true, status: 'bloqueado' }));
    await assertFails(updateDoc(ana, { selo: true, email: 'x@x.com' }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'bia'), { selo: true }));
  });

  it('aluno grava a própria escolha da estimativa de carga por RM (só booleano)', async () => {
    const ana = doc(db('ana'), 'usuarios', 'ana');
    await assertSucceeds(updateDoc(ana, { estimativaRm: true }));
    await assertSucceeds(updateDoc(ana, { estimativaRm: false }));
    await assertFails(updateDoc(ana, { estimativaRm: 'sim' }));
    await assertFails(updateDoc(ana, { estimativaRm: 1 }));
    await assertFails(updateDoc(ana, { estimativaRm: null }));
    await assertFails(updateDoc(ana, { estimativaRm: true, papel: 'coach' }));
    await assertFails(updateDoc(ana, { estimativaRm: true, status: 'bloqueado' }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'bia'), { estimativaRm: true }));
  });

  it('coroa e ajuste prioritário: só o coach grava; o aluno não se dá o prêmio', async () => {
    const ana = doc(db('ana'), 'usuarios', 'ana');
    await assertFails(updateDoc(ana, { vozDoAppAte: futuro }));
    await assertFails(updateDoc(ana, { ajustePrioritario: true }));
    await assertFails(updateDoc(ana, { selo: true, vozDoAppAte: futuro }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'bia'), { vozDoAppAte: futuro }));
    const alunaDoCoach = doc(db('coach'), 'usuarios', 'ana');
    await assertSucceeds(updateDoc(alunaDoCoach, { vozDoAppAte: futuro, ajustePrioritario: true }));
    await assertSucceeds(updateDoc(alunaDoCoach, { ajustePrioritario: deleteField() }));
  });

  it('usuário altera só o próprio nome', async () => {
    await assertSucceeds(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { nome: 'Ana Maria' }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'bia'), { nome: 'Hack' }));
  });

  // Troca de e-mail: só coaches (tela Minha conta). Aluno troca por manutenção (Admin SDK).
  describe('e-mail', () => {
    const comToken = (uid: string, email: string) =>
      doc(contexto(uid, { email, ...fator(uid) }).firestore() as unknown as Firestore, 'usuarios', uid);

    it('aluno não altera o próprio e-mail, nem igual ao do login', async () => {
      await assertFails(updateDoc(comToken('ana', 'nova@x.com'), { email: 'nova@x.com' }));
      await assertFails(updateDoc(comToken('ana', 'nova@x.com'), { email: 'nova@x.com', nome: 'Ana M' }));
    });
    it('coach altera o próprio e-mail', () =>
      assertSucceeds(updateDoc(comToken('coach', 'novo@x.com'), { email: 'novo@x.com' })));
  });

  it('usuário não altera papel, status ou pagoAte', async () => {
    const ana = doc(db('ana'), 'usuarios', 'ana');
    await assertFails(updateDoc(ana, { papel: 'coach' }));
    await assertFails(updateDoc(ana, { pagoAte: Timestamp.fromMillis(Date.now() + 365 * DIA) }));
    await assertFails(updateDoc(ana, { nome: 'Ana', status: 'bloqueado' }));
    await assertFails(updateDoc(doc(db('blq'), 'usuarios', 'blq'), { status: 'ativo' }));
    await assertFails(updateDoc(doc(db('exp'), 'usuarios', 'exp'), { pagoAte: futuro }));
    await assertFails(updateDoc(doc(db('agu'), 'usuarios', 'agu'), { status: 'ativo' }));
  });

  // Pix simples: o aluno informa o pagamento (mesmo vencido/bloqueado); o coach define a mensalidade.
  describe('pix', () => {
    it('aluno informa o pagamento com a hora do servidor, mesmo vencido, bloqueado ou aguardando', async () => {
      for (const uid of ['ana', 'exp', 'blq', 'agu'])
        await assertSucceeds(updateDoc(doc(db(uid), 'usuarios', uid), { pagamentoInformadoEm: serverTimestamp() }));
    });
    it('data arbitrária, apagar o campo ou informar por outro aluno: negado', async () => {
      const exp = doc(db('exp'), 'usuarios', 'exp');
      await assertFails(updateDoc(exp, { pagamentoInformadoEm: passado }));
      await assertFails(updateDoc(exp, { pagamentoInformadoEm: futuro }));
      await assertFails(updateDoc(exp, { pagamentoInformadoEm: true }));
      await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'bia'), { pagamentoInformadoEm: serverTimestamp() }));
      await env.withSecurityRulesDisabled((ctx) =>
        updateDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'exp'), { pagamentoInformadoEm: passado }));
      await assertFails(updateDoc(exp, { pagamentoInformadoEm: deleteField() }));
    });
    it('aluno não grava mensalidade, pagoAte nem status junto com o aviso', async () => {
      const exp = doc(db('exp'), 'usuarios', 'exp');
      await assertFails(updateDoc(exp, { mensalidade: 1 }));
      await assertFails(updateDoc(exp, { pagamentoInformadoEm: serverTimestamp(), mensalidade: 1 }));
      await assertFails(updateDoc(exp, { pagamentoInformadoEm: serverTimestamp(), pagoAte: futuro }));
      await assertFails(updateDoc(doc(db('blq'), 'usuarios', 'blq'), { pagamentoInformadoEm: serverTimestamp(), status: 'ativo' }));
    });
    it('coach grava a mensalidade (> 0 e até 100000) e apaga o campo', async () => {
      const ana = doc(db('coach'), 'usuarios', 'ana');
      await assertSucceeds(updateDoc(ana, { mensalidade: 150 }));
      await assertSucceeds(updateDoc(ana, { mensalidade: 99.9 }));
      await assertSucceeds(updateDoc(ana, { mensalidade: 100000 }));
      await assertSucceeds(updateDoc(ana, { mensalidade: deleteField() }));
    });
    it('coach não grava mensalidade inválida', async () => {
      const ana = doc(db('coach'), 'usuarios', 'ana');
      for (const v of [0, -10, 100001, '150', null, true]) await assertFails(updateDoc(ana, { mensalidade: v }));
    });
    it('coach confirma: avança pagoAte e limpa o aviso', async () => {
      await env.withSecurityRulesDisabled((ctx) =>
        updateDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'exp'), { pagamentoInformadoEm: Timestamp.now() }));
      await assertSucceeds(updateDoc(doc(db('coach'), 'usuarios', 'exp'), { pagoAte: futuro, pagamentoInformadoEm: deleteField() }));
    });
  });

  it('coach arquiva, reativa e apaga aluno arquivado', async () => {
    const c = db('coach');
    await assertSucceeds(updateDoc(doc(c, 'usuarios', 'ana'), { status: 'arquivado' }));
    await assertSucceeds(updateDoc(doc(c, 'usuarios', 'ana'), { status: 'ativo' }));
    await assertSucceeds(deleteDoc(doc(c, 'usuarios', 'arq')));
    await assertSucceeds(deleteDoc(doc(c, 'notas', 'arq')));
  });

  it('coach libera aluno e só ele apaga', async () => {
    await assertSucceeds(updateDoc(doc(db('coach'), 'usuarios', 'agu'), { status: 'ativo', pagoAte: futuro }));
    await assertFails(deleteDoc(doc(db('ana'), 'usuarios', 'ana')));
    await assertSucceeds(deleteDoc(doc(db('coach'), 'usuarios', 'ana')));
  });
});

// Aluno presencial (sem login): criarAlunoPresencial / darAcessoAoApp em src/lib/acoes.ts.
describe('aluno presencial', () => {
  const pres = { papel: 'aluno', status: 'ativo', presencial: true, nome: 'Pres', email: '', criadoEm: serverTimestamp() };
  beforeEach(async () => {
    const c = db('coach');
    await setDoc(doc(c, 'usuarios', 'pres'), pres);
    await setDoc(doc(c, 'mesos', 'm_pres'), { alunoId: 'pres', nome: 'Meso 1', semanas: 8, frequencia: 3 });
    await setDoc(doc(c, 'registros', 'm_pres_s01_t1'), registro('pres'));
  });

  it('coach cria, lê e anota cargas', async () => {
    await assertSucceeds(getDoc(doc(db('coach'), 'usuarios', 'pres')));
    await assertSucceeds(updateDoc(reg('coach', 'm_pres_s01_t1'), { 'cargas.sup.s2': 50, atualizadoEm: serverTimestamp() }));
  });

  it('nenhum aluno lê o perfil, os mesos ou os registros do presencial', async () => {
    await assertFails(getDoc(doc(db('ana'), 'usuarios', 'pres')));
    await assertFails(getDoc(doc(db('ana'), 'mesos', 'm_pres')));
    await assertFails(getDoc(reg('ana', 'm_pres_s01_t1')));
    await assertFails(getDocs(query(collection(db('ana'), 'mesos'), where('alunoId', '==', 'pres'))));
    await assertFails(getDocs(query(collection(db('ana'), 'registros'), where('alunoId', '==', 'pres'))));
  });

  it('coach dá acesso ao app: perfil novo, troca alunoId em lote, apaga o antigo', async () => {
    const c = db('coach');
    await assertSucceeds(updateDoc(doc(c, 'usuarios', 'pres'), { migradoPara: 'nova' }));
    await assertSucceeds(
      setDoc(doc(c, 'usuarios', 'nova'), { papel: 'aluno', status: 'ativo', pagoAte: futuro, nome: 'Pres', email: 'p@x.com' }),
    );
    const b = writeBatch(c);
    b.update(doc(c, 'mesos', 'm_pres'), { alunoId: 'nova' });
    b.update(doc(c, 'registros', 'm_pres_s01_t1'), { alunoId: 'nova' });
    await assertSucceeds(b.commit());
    await assertSucceeds(deleteDoc(doc(c, 'usuarios', 'pres')));
    // A aluna nova vê o histórico e continua anotando no mesmo registro.
    await assertSucceeds(getDoc(doc(db('nova'), 'mesos', 'm_pres')));
    await assertSucceeds(updateDoc(reg('nova', 'm_pres_s01_t1'), { 'cargas.sup.s3': 55, atualizadoEm: serverTimestamp() }));
    await assertFails(getDoc(doc(db('ana'), 'mesos', 'm_pres')));
  });
});

describe('mesos', () => {
  it('aluno liberado lê o próprio meso (doc e consulta)', async () => {
    await assertSucceeds(getDoc(doc(db('ana'), 'mesos', 'm_ana')));
    await assertSucceeds(getDocs(query(collection(db('ana'), 'mesos'), where('alunoId', '==', 'ana'))));
  });

  it('aluno não lê meso de outro aluno nem lista tudo', async () => {
    await assertFails(getDoc(doc(db('ana'), 'mesos', 'm_bia')));
    await assertFails(getDocs(collection(db('ana'), 'mesos')));
  });

  it('vencido há 3 dias (tolerância de 7) ainda lê; há 8 dias (exp) não', async () => {
    await assertSucceeds(getDoc(doc(db('car'), 'mesos', 'm_car')));
    await assertFails(getDoc(doc(db('exp'), 'mesos', 'm_exp')));
  });

  it('vencido, bloqueado, aguardando ou sem cadastro não lê', async () => {
    for (const uid of ['exp', 'blq', 'agu']) await assertFails(getDoc(doc(db(uid), 'mesos', `m_${uid}`)));
    await assertFails(getDocs(query(collection(db('novo'), 'mesos'), where('alunoId', '==', 'novo'))));
  });

  it('arquivado não lê o próprio meso', () => assertFails(getDoc(doc(db('arq'), 'mesos', 'm_arq'))));

  it('só o coach escreve', async () => {
    await assertFails(updateDoc(doc(db('ana'), 'mesos', 'm_ana'), { semanas: 12 }));
    await assertFails(setDoc(doc(db('ana'), 'mesos', 'm_novo'), { alunoId: 'ana', nome: 'Meu' }));
    await assertFails(deleteDoc(doc(db('ana'), 'mesos', 'm_ana')));
    await assertSucceeds(setDoc(doc(db('coach'), 'mesos', 'm_novo'), { alunoId: 'bia', nome: 'Meso 2' }));
    await assertSucceeds(updateDoc(doc(db('coach'), 'mesos', 'm_ana'), { semanas: 12 }));
    await assertSucceeds(deleteDoc(doc(db('coach'), 'mesos', 'm_bia')));
  });
});

describe('registros', () => {
  it('aluno liberado lê os próprios (doc e consulta)', async () => {
    await assertSucceeds(getDoc(reg('ana', 'm_ana_s01_t1')));
    await assertSucceeds(getDocs(query(collection(db('ana'), 'registros'), where('alunoId', '==', 'ana'))));
  });

  it('aluno não lê registro de outro nem lista tudo', async () => {
    await assertFails(getDoc(reg('ana', 'm_bia_s01_t1')));
    await assertFails(getDocs(collection(db('ana'), 'registros')));
  });

  it('vencido, bloqueado ou aguardando não lê nem escreve', async () => {
    for (const uid of ['exp', 'blq', 'agu']) {
      await assertFails(getDoc(reg(uid, `m_${uid}_s01_t1`)));
      await assertFails(setDoc(reg(uid, `m_${uid}_s01_t2`), { ...registro(uid, 1, 2), atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(reg(uid, `m_${uid}_s01_t1`), { 'cargas.sup.s2': 50, atualizadoEm: serverTimestamp() }));
    }
  });

  it('vencido há 3 dias ainda grava e lê o registro; há 8 dias (exp) não', async () => {
    await assertSucceeds(getDoc(reg('car', 'm_car_s01_t1')));
    await assertSucceeds(updateDoc(reg('car', 'm_car_s01_t1'), { 'cargas.sup.s2': 50, atualizadoEm: serverTimestamp() }));
    await assertFails(updateDoc(reg('exp', 'm_exp_s01_t1'), { 'cargas.sup.s2': 50, atualizadoEm: serverTimestamp() }));
  });

  it('aluno grava registro de semana passada (sync atrasado) → permitido', async () => {
    // Guarda: as regras não travam por semana. Carga anotada offline numa semana que já passou
    // sincroniza depois; se fosse negada, a carga se perderia. (Correção sem Iniciar não conta como
    // treino, mas isso é calculado no aparelho, não aqui.)
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'mesos', 'm_ana'), { inicio: new Date(Date.now() - 21 * DIA).toISOString().slice(0, 10) }, { merge: true }),
    );
    await assertSucceeds(updateDoc(reg('ana', 'm_ana_s01_t1'), { 'cargas.sup.s2': 45, atualizadoEm: serverTimestamp() }));
    await assertSucceeds(setDoc(reg('ana', 'm_ana_s01_t2'), { ...registro('ana', 1, 2), atualizadoEm: serverTimestamp() }, { merge: true }));
  });

  describe('criação', () => {
    // Como o app (registro em src/lib/acoes.ts): sempre com atualizadoEm = serverTimestamp().
    const criar = (dados: object, id = 'm_ana_s02_t1') =>
      setDoc(reg('ana', id), { atualizadoEm: serverTimestamp(), ...dados }, { merge: true });

    it('permite registro próprio com merge', () =>
      assertSucceeds(criar({ ...registro('ana', 2, 1), realizadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() })));
    it('nega alunoId de outro', () => assertFails(criar({ ...registro('ana', 2, 1), alunoId: 'bia' })));
    it('nega meso de outro aluno', () =>
      assertFails(criar({ ...registro('ana', 2, 1), mesoId: 'm_bia' }, 'm_bia_s02_t1')));
    it('nega meso inexistente', () =>
      assertFails(criar({ ...registro('ana', 2, 1), mesoId: 'm_nada' }, 'm_nada_s02_t1')));
    it('nega semana ou treino não inteiros', async () => {
      await assertFails(criar({ ...registro('ana', 2, 1), semana: '2' }));
      await assertFails(criar({ ...registro('ana', 2, 1), semana: 1.5 }, 'm_ana_s01.5_t1'));
      await assertFails(criar({ ...registro('ana', 2, 1), treino: 1.5 }, 'm_ana_s02_t1.5'));
    });
    it('permite reps feitas junto', () =>
      assertSucceeds(criar({ ...registro('ana', 2, 1), reps: { sup: { s1: 12 } } })));
    it('permite lados (esquerdo) junto com o total em cargas', () =>
      assertSucceeds(criar({ ...registro('ana', 2, 1), cargas: { rosca: { s1: 12 } }, lados: { rosca: { s1: 6 } } })));
    it('permite as repetições que sobraram (rir) junto', () =>
      assertSucceeds(criar({ ...registro('ana', 2, 1), rir: { sup: { s3: 2 } } })));
    it('nega rir que não é mapa', async () => {
      await assertFails(criar({ ...registro('ana', 2, 1), rir: 2 }));
      await assertFails(criar({ ...registro('ana', 2, 1), rir: 'x' }));
    });
    it('permite unidades (kg ou lb da tela, #450)', () =>
      assertSucceeds(criar({ ...registro('ana', 2, 1), cargas: { rosca: { s1: 22.68 } }, unidades: { rosca: 'lb' } })));
    it('nega unidades que não é mapa', () => assertFails(criar({ ...registro('ana', 2, 1), unidades: 'lb' })));
    it('nega lados que não é mapa', async () => {
      await assertFails(criar({ ...registro('ana', 2, 1), lados: 6 }));
      await assertFails(criar({ ...registro('ana', 2, 1), lados: 'x' }));
    });
    it('permite pc (kg do corpo por exercício) junto', () =>
      assertSucceeds(criar({ ...registro('ana', 2, 1), pc: { sup: 70, rem: 0 } })));
    it('permite séries confirmadas (ok) junto', () =>
      assertSucceeds(criar({ ...registro('ana', 2, 1), reps: { iso: { s2: 30 } }, ok: { iso: { s2: true } } })));
    it('nega ok que não é mapa', async () => {
      await assertFails(criar({ ...registro('ana', 2, 1), ok: true }));
      await assertFails(criar({ ...registro('ana', 2, 1), ok: 'x' }));
    });
    it('nega pc que não é mapa', async () => {
      await assertFails(criar({ ...registro('ana', 2, 1), pc: 70 }));
      await assertFails(criar({ ...registro('ana', 2, 1), pc: 'x' }));
    });
    it('nega campo extra', () => assertFails(criar({ ...registro('ana', 2, 1), nota: 10 })));
    it('nega id que não bate com meso/semana/treino', async () => {
      await assertFails(criar(registro('ana', 2, 1), 'qualquer'));
      await assertFails(criar(registro('ana', 3, 1), 'm_ana_s02_t1'));
      await assertFails(criar(registro('ana', 2, 2), 'm_ana_s02_t1'));
    });
    it('nega semana ou treino fora do meso (8 semanas, 3 treinos)', async () => {
      await assertFails(criar(registro('ana', 0, 1), 'm_ana_s00_t1'));
      await assertFails(criar(registro('ana', 9, 1), 'm_ana_s09_t1'));
      await assertFails(criar(registro('ana', 2, 0), 'm_ana_s02_t0'));
      await assertFails(criar(registro('ana', 2, 4), 'm_ana_s02_t4'));
      await assertSucceeds(criar(registro('ana', 8, 3), 'm_ana_s08_t3'));
    });
    it('nega tipos errados em realizado, cargas e reps', async () => {
      await assertFails(criar({ ...registro('ana', 2, 1), realizado: 'sim' }));
      await assertFails(criar({ ...registro('ana', 2, 1), cargas: 40 }));
      await assertFails(criar({ ...registro('ana', 2, 1), reps: 'doze' }));
    });
    it('nega atualizadoEm ausente ou escolhido pelo aparelho', async () => {
      await assertFails(setDoc(reg('ana', 'm_ana_s02_t1'), registro('ana', 2, 1), { merge: true }));
      await assertFails(criar({ ...registro('ana', 2, 1), atualizadoEm: futuro }));
    });
    it('realizadoEm só pode ser a hora do servidor ou null', async () => {
      await assertFails(criar({ ...registro('ana', 2, 1), realizadoEm: passado }));
      await assertSucceeds(criar({ ...registro('ana', 2, 2), realizadoEm: null }, 'm_ana_s02_t2'));
    });
  });

  describe('inicioEm (tempo real do treino)', () => {
    const id = { alunoId: 'ana', mesoId: 'm_ana', semana: 1, treino: 1 }
    const agora = () => ({ atualizadoEm: serverTimestamp() })

    it('criação aceita inicioEm = hora do servidor; nega hora escolhida pelo aparelho', async () => {
      const criar = (dados: object, i: string) => setDoc(reg('ana', i), { ...registro('ana', 3, 1), ...agora(), ...dados }, { merge: true })
      await assertSucceeds(criar({ inicioEm: serverTimestamp() }, 'm_ana_s03_t1'));
      await assertFails(criar({ inicioEm: passado }, 'm_ana_s03_t1'));
    });
    it('atualização grava inicioEm = hora do servidor (updateDoc e setDoc merge)', async () => {
      await assertSucceeds(updateDoc(reg('ana', 'm_ana_s01_t1'), { inicioEm: serverTimestamp(), ...agora() }));
      await assertSucceeds(setDoc(reg('ana', 'm_ana_s01_t2'), { ...id, treino: 2, inicioEm: serverTimestamp(), ...agora() }, { merge: true }));
    });
    it('nega inicioEm inventado na atualização', async () => {
      await assertFails(updateDoc(reg('ana', 'm_ana_s01_t1'), { inicioEm: passado, ...agora() }));
      await assertFails(updateDoc(reg('ana', 'm_ana_s01_t1'), { inicioEm: futuro, ...agora() }));
    });
    it('depois de gravado, reenviar o mesmo valor não muda; editar carga não mexe nele', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      await assertSucceeds(updateDoc(r, { inicioEm: serverTimestamp(), ...agora() }));
      await assertSucceeds(updateDoc(r, { 'cargas.sup.s2': 50, ...agora() }));
      await assertFails(updateDoc(r, { inicioEm: passado, ...agora() }));
    });
    it('o aluno remove inicioEm (e cargas) do próprio registro; hora escolhida continua negada', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      await assertSucceeds(updateDoc(r, { inicioEm: serverTimestamp(), 'cargas.sup.s1': 40, ...agora() }));
      await assertSucceeds(updateDoc(r, { inicioEm: deleteField(), 'cargas.sup.s1': deleteField(), ...agora() }));
      await assertFails(updateDoc(r, { inicioEm: passado, ...agora() }));
    });
    it('outro aluno não grava inicioEm no registro alheio', () =>
      assertFails(updateDoc(reg('bia', 'm_ana_s01_t1'), { inicioEm: serverTimestamp(), ...agora() })));
  });

  describe('atualização', () => {
    it('confirma e desfaz uma série (ok) por campo; outro aluno não', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      await assertSucceeds(updateDoc(r, { 'ok.sup.s1': true, atualizadoEm: serverTimestamp() }));
      await assertSucceeds(updateDoc(r, { 'ok.sup.s1': deleteField(), atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(reg('bia', 'm_ana_s01_t1'), { 'ok.sup.s1': true, atualizadoEm: serverTimestamp() }));
    });

    it('permite cargas por campo (updateDoc com caminho pontilhado)', () =>
      assertSucceeds(updateDoc(reg('ana', 'm_ana_s01_t1'), { 'cargas.sup.s2': 42.5, atualizadoEm: serverTimestamp() })));

    it('permite setDoc merge com cargas aninhadas e identidade repetida (offline)', () =>
      assertSucceeds(
        setDoc(
          reg('ana', 'm_ana_s01_t1'),
          { ...registro('ana'), cargas: { agach: { s1: 80 } }, atualizadoEm: serverTimestamp() },
          { merge: true },
        ),
      ));

    it('permite reps feitas por setDoc merge (como registrarReps)', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      const id = { alunoId: 'ana', mesoId: 'm_ana', semana: 1, treino: 1 };
      await assertSucceeds(setDoc(r, { ...id, reps: { sup: { s1: 12 } }, atualizadoEm: serverTimestamp() }, { merge: true }));
      await assertSucceeds(setDoc(r, { ...id, reps: { sup: { s2: null } }, atualizadoEm: serverTimestamp() }, { merge: true }));
    });

    it('permite rir por setDoc merge (como registrarRir) e apagar', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      const id = { alunoId: 'ana', mesoId: 'm_ana', semana: 1, treino: 1 };
      await assertSucceeds(setDoc(r, { ...id, rir: { sup: { s3: 1 } }, atualizadoEm: serverTimestamp() }, { merge: true }));
      await assertSucceeds(setDoc(r, { ...id, rir: { sup: { s3: null } }, atualizadoEm: serverTimestamp() }, { merge: true }));
    });

    it('permite carga por lado por setDoc merge (cargas + lados na mesma escrita) e apagar os dois', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      const id = { alunoId: 'ana', mesoId: 'm_ana', semana: 1, treino: 1 };
      await assertSucceeds(setDoc(r, { ...id, cargas: { rosca: { s1: 12 } }, lados: { rosca: { s1: 6 } }, atualizadoEm: serverTimestamp() }, { merge: true }));
      await assertSucceeds(setDoc(r, { ...id, cargas: { rosca: { s1: null } }, lados: { rosca: { s1: null } }, atualizadoEm: serverTimestamp() }, { merge: true }));
      await assertSucceeds(updateDoc(r, { 'lados.rosca.s2': 5, 'cargas.rosca.s2': 10, atualizadoEm: serverTimestamp() }));
    });

    it('lados não liberam mudar alunoId ou semana', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      await assertFails(setDoc(r, { alunoId: 'bia', lados: { rosca: { s1: 6 } } }, { merge: true }));
      await assertFails(setDoc(r, { semana: 2, lados: { rosca: { s1: 6 } } }, { merge: true }));
    });

    it('reps não liberam mudar alunoId ou semana', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      await assertFails(setDoc(r, { alunoId: 'bia', reps: { sup: { s1: 12 } } }, { merge: true }));
      await assertFails(setDoc(r, { semana: 2, reps: { sup: { s1: 12 } } }, { merge: true }));
    });

    it('permite pc por campo e por setDoc merge; nega pc não-mapa', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      const id = { alunoId: 'ana', mesoId: 'm_ana', semana: 1, treino: 1 };
      await assertSucceeds(updateDoc(r, { 'pc.sup': 70, atualizadoEm: serverTimestamp() }));
      await assertSucceeds(updateDoc(r, { 'pc.sup': 0, atualizadoEm: serverTimestamp() }));
      await assertSucceeds(setDoc(r, { ...id, pc: { rem: 70 }, atualizadoEm: serverTimestamp() }, { merge: true }));
      await assertFails(updateDoc(r, { pc: 70, atualizadoEm: serverTimestamp() }));
      await assertFails(setDoc(r, { ...id, pc: 'x', atualizadoEm: serverTimestamp() }, { merge: true }));
    });

    it('permite marcar realizado', () =>
      assertSucceeds(
        updateDoc(reg('ana', 'm_ana_s01_t1'), { realizado: true, realizadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() }),
      ));

    it('como marcarRealizado e registrarCarga: desmarca com null e edita carga sem reenviar realizadoEm', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      const id = { alunoId: 'ana', mesoId: 'm_ana', semana: 1, treino: 1 };
      const agora = () => ({ atualizadoEm: serverTimestamp() });
      await assertSucceeds(setDoc(r, { ...id, realizado: true, realizadoEm: serverTimestamp(), ...agora() }, { merge: true }));
      await assertSucceeds(setDoc(r, { ...id, cargas: { sup: { s2: 45 } }, ...agora() }, { merge: true }));
      await assertSucceeds(setDoc(r, { ...id, realizado: false, realizadoEm: null, ...agora() }, { merge: true }));
    });

    it('como marcarRealizado novo: desfazer e concluir de novo sem reenviar realizadoEm (a hora original fica)', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      const id = { alunoId: 'ana', mesoId: 'm_ana', semana: 1, treino: 1 };
      const agora = () => ({ atualizadoEm: serverTimestamp() });
      await assertSucceeds(setDoc(r, { ...id, realizado: true, realizadoEm: serverTimestamp(), ...agora() }, { merge: true }));
      await assertSucceeds(setDoc(r, { ...id, realizado: false, ...agora() }, { merge: true }));
      await assertSucceeds(setDoc(r, { ...id, realizado: true, ...agora() }, { merge: true }));
    });

    it('nega sem atualizadoEm, realizadoEm inventado ou tipos errados', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      await assertFails(updateDoc(r, { 'cargas.sup.s2': 50 }));
      await assertFails(updateDoc(r, { 'cargas.sup.s2': 50, atualizadoEm: futuro }));
      await assertFails(updateDoc(r, { realizado: true, realizadoEm: passado, atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(r, { realizado: 1, atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(r, { cargas: 'x', atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(r, { reps: 3, atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(r, { lados: 3, atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(r, { rir: 3, atualizadoEm: serverTimestamp() }));
    });

    it('nega mudar alunoId, mesoId, semana, treino ou campo extra', async () => {
      const r = reg('ana', 'm_ana_s01_t1');
      await assertFails(updateDoc(r, { alunoId: 'bia' }));
      await assertFails(updateDoc(r, { mesoId: 'm_bia' }));
      await assertFails(updateDoc(r, { semana: 2 }));
      await assertFails(updateDoc(r, { treino: 2 }));
      await assertFails(updateDoc(r, { nota: 10 }));
      await assertFails(setDoc(r, { semana: 2, cargas: { sup: { s1: 1 } } }, { merge: true }));
    });

    it('nega alterar registro de outro aluno', () =>
      assertFails(updateDoc(reg('ana', 'm_bia_s01_t1'), { 'cargas.sup.s2': 1, atualizadoEm: serverTimestamp() })));
  });

  it('só o coach apaga; coach lê e escreve qualquer um', async () => {
    await assertFails(deleteDoc(reg('ana', 'm_ana_s01_t1')));
    await assertSucceeds(getDoc(reg('coach', 'm_bia_s01_t1')));
    await assertSucceeds(updateDoc(reg('coach', 'm_bia_s01_t1'), { semana: 2 }));
    await assertSucceeds(deleteDoc(reg('coach', 'm_bia_s01_t1')));
  });
});

describe('notas', () => {
  const nota = (uid: string | undefined, id: string) => doc(db(uid), 'notas', id);
  // Como o app: setDoc merge com serverTimestamp.
  const gravar = (uid: string, id: string, extra: object = {}) =>
    setDoc(
      nota(uid, id),
      { alunoId: id, exercicios: { Supino: 'banco 3' }, atualizadoEm: serverTimestamp(), ...extra },
      { merge: true },
    );

  beforeEach(() =>
    env.withSecurityRulesDisabled(async (ctx) => {
      const admin = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(admin, 'notas', 'ana'), { alunoId: 'ana', exercicios: { Supino: 'antiga' }, atualizadoEm: passado });
      await setDoc(doc(admin, 'notas', 'bia'), { alunoId: 'bia', exercicios: {}, atualizadoEm: passado });
    }),
  );

  it('aluno liberado lê e grava a própria nota (nova e existente)', async () => {
    await assertSucceeds(getDoc(nota('ana', 'ana')));
    await assertSucceeds(gravar('ana', 'ana'));
    await assertSucceeds(getDoc(nota('bia', 'bia')));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore() as unknown as Firestore, 'notas', 'ana'));
    });
    await assertSucceeds(gravar('ana', 'ana'));
  });

  it('aluno não lê nem escreve nota de outro', async () => {
    await assertFails(getDoc(nota('ana', 'bia')));
    await assertFails(gravar('ana', 'bia'));
    await assertFails(gravar('ana', 'bia', { alunoId: 'ana' }));
    await assertFails(deleteDoc(nota('ana', 'bia')));
  });

  it('vencido, bloqueado, aguardando e anônimo não leem nem escrevem', async () => {
    for (const uid of ['exp', 'blq', 'agu']) {
      await assertFails(getDoc(nota(uid, uid)));
      await assertFails(gravar(uid, uid));
    }
    await assertFails(getDoc(nota(undefined, 'ana')));
    await assertFails(setDoc(nota(undefined, 'ana'), { alunoId: 'ana', exercicios: {}, atualizadoEm: serverTimestamp() }));
  });

  it('coach lê e escreve qualquer nota', async () => {
    await assertSucceeds(getDoc(nota('coach', 'ana')));
    await assertSucceeds(setDoc(nota('coach', 'bia'), { alunoId: 'bia', exercicios: { Remada: 'x' } }, { merge: true }));
    await assertSucceeds(deleteDoc(nota('coach', 'ana')));
  });

  it('nega campo extra, alunoId errado, exercicios não-mapa e atualizadoEm do aparelho', async () => {
    await assertFails(gravar('ana', 'ana', { extra: 1 }));
    await assertFails(gravar('ana', 'ana', { alunoId: 'bia' }));
    await assertFails(gravar('ana', 'ana', { exercicios: 'texto' }));
    await assertFails(gravar('ana', 'ana', { exercicios: ['a'] }));
    await assertFails(gravar('ana', 'ana', { atualizadoEm: futuro }));
    await assertFails(setDoc(nota('ana', 'ana'), { alunoId: 'ana', exercicios: {} }, { merge: true }));
  });

  it('data da anotação: aluno grava e apaga (com a anotação); datas precisa ser mapa', async () => {
    await assertSucceeds(gravar('ana', 'ana', { datas: { Supino: serverTimestamp() } }));
    await assertSucceeds(
      setDoc(nota('ana', 'ana'), { alunoId: 'ana', exercicios: { Supino: deleteField() }, datas: { Supino: deleteField() }, atualizadoEm: serverTimestamp() }, { merge: true }),
    );
    await assertFails(gravar('ana', 'ana', { datas: 'texto' }));
    await assertFails(gravar('ana', 'ana', { datas: ['a'] }));
    await assertFails(gravar('ana', 'bia', { datas: { Supino: serverTimestamp() } }));
  });

  it('coach apaga a anotação do aluno', async () => {
    await assertSucceeds(
      setDoc(nota('coach', 'ana'), { exercicios: { Supino: deleteField() }, datas: { Supino: deleteField() }, atualizadoEm: serverTimestamp() }, { merge: true }),
    );
  });

  it('limita exercicios a 300 chaves', async () => {
    const mapa = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`ex${i}`, 't']));
    await assertSucceeds(gravar('ana', 'ana', { datas: mapa(299) }));
    await assertFails(gravar('bia', 'bia', { datas: mapa(301) }));
    // 299 (e não 300): com 300 nomes o emulador falha ao avaliar get() em me() (limite do motor de regras), então o teto efetivo é 299.
    await assertSucceeds(gravar('ana', 'ana', { exercicios: mapa(299) }));
    await assertFails(gravar('bia', 'bia', { exercicios: mapa(301) }));
  });
});

// Chave da API de IA: só o coach (com 2º fator) toca.
describe('segredos (chave da IA)', () => {
  const ref = (uid: string | undefined, id = 'ia') => doc(db(uid), 'segredos', id);
  const chave = 'sk-ant-api03-' + 'x'.repeat(30);
  const gravar = (uid: string | undefined, extra: object = {}, id = 'ia') =>
    setDoc(ref(uid, id), { chave, atualizadoEm: serverTimestamp(), ...extra });

  beforeEach(() =>
    env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, 'segredos', 'ia'), { chave, atualizadoEm: passado });
    }),
  );

  it('coach lê e apaga a chave antiga, mas ninguém grava mais (a chave vive no Worker push)', async () => {
    await assertSucceeds(getDoc(ref('coach')));
    await assertFails(gravar('coach'));
    await assertFails(gravar('coach', { atualizadoEm: serverTimestamp() }, 'ia'));
    await assertSucceeds(deleteDoc(ref('coach')));
    await assertFails(gravar('coach'));
  });

  it('aluno (liberado ou não), anônimo e coach sem 2º fator não leem nem gravam', async () => {
    for (const uid of ['ana', 'exp', 'blq', 'agu', undefined]) {
      await assertFails(getDoc(ref(uid)));
      await assertFails(gravar(uid));
      await assertFails(deleteDoc(ref(uid)));
    }
    const semFator = contexto('coach', SEM_FATOR).firestore() as unknown as Firestore;
    await assertFails(getDoc(doc(semFator, 'segredos', 'ia')));
    await assertFails(setDoc(doc(semFator, 'segredos', 'ia'), { chave, atualizadoEm: serverTimestamp() }));
  });

  it('nega outro documento, chave fora do formato, campo extra e data do aparelho', async () => {
    await assertFails(gravar('coach', {}, 'outro'));
    await assertFails(getDoc(ref('coach', 'outro')));
    await assertFails(gravar('coach', { chave: 'curta' }));
    await assertFails(gravar('coach', { chave: 'abc-' + 'x'.repeat(30) }));
    await assertFails(gravar('coach', { chave: 'sk-ant-' + 'x'.repeat(400) }));
    await assertFails(gravar('coach', { chave: 123 }));
    await assertFails(gravar('coach', { extra: 1 }));
    await assertFails(gravar('coach', { atualizadoEm: futuro }));
  });
});

// Pedido de exclusão total (LGPD): só o coach cria/lê/apaga; o workflow diário usa a Admin SDK.
describe('exclusoes', () => {
  const ex = (uid: string | undefined, id = 'ana') => doc(db(uid), 'exclusoes', id);
  const semCoach = (token: object) => doc(contexto('coach', token).firestore() as unknown as Firestore, 'exclusoes', 'ana');
  const existente = () =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'exclusoes', 'ana'), { em: Timestamp.now() }),
    );

  it('coach com 2º fator cria, lê, atualiza e apaga', async () => {
    await assertSucceeds(setDoc(ex('coach'), { em: serverTimestamp() }));
    await assertSucceeds(getDoc(ex('coach')));
    await assertSucceeds(getDocs(collection(db('coach'), 'exclusoes')));
    await assertSucceeds(setDoc(ex('coach'), { em: serverTimestamp() }));
    await assertSucceeds(deleteDoc(ex('coach')));
  });

  it('coach sem 2º fator, aluno e anônimo: tudo negado', async () => {
    await existente();
    await assertFails(setDoc(semCoach(SEM_FATOR), { em: serverTimestamp() }));
    await assertFails(getDoc(semCoach(SEM_FATOR)));
    await assertFails(deleteDoc(semCoach(SEM_FATOR)));
    for (const uid of ['ana', 'bia', undefined]) {
      await assertFails(setDoc(ex(uid, 'ana'), { em: serverTimestamp() }));
      await assertFails(setDoc(ex(uid, 'novo'), { em: serverTimestamp() }));
      await assertFails(getDoc(ex(uid, 'ana')));
      await assertFails(deleteDoc(ex(uid, 'ana')));
    }
  });

  it('coach: nega chave extra, em diferente de serverTimestamp e sem em', async () => {
    await assertFails(setDoc(ex('coach'), { em: serverTimestamp(), motivo: 'x' }));
    await assertFails(setDoc(ex('coach'), { em: passado }));
    await assertFails(setDoc(ex('coach'), { em: futuro }));
    await assertFails(setDoc(ex('coach'), { em: 'agora' }));
    await assertFails(setDoc(ex('coach'), {}));
  });
});

// Uso das telas: só o coach (com 2º fator) soma e lê; aluno nem lê; ninguém apaga.
describe('usoTelas', () => {
  const uso = (uid: string | undefined, id = '2026-12-14_coach') => doc(db(uid), 'usoTelas', id);
  const soma = (extra: object = {}) => ({ telas: { inicio: increment(2), alunos: increment(1) }, em: serverTimestamp(), ...extra });

  it('coach soma (cria e acumula) e lê o período', async () => {
    await assertSucceeds(setDoc(uso('coach'), soma(), { merge: true }));
    await assertSucceeds(setDoc(uso('coach'), soma(), { merge: true }));
    const lido = await getDoc(uso('coach'));
    if (lido.data()?.telas.inicio !== 4) throw new Error('não acumulou');
    await assertSucceeds(getDocs(collection(db('coach'), 'usoTelas')));
  });

  it('aluno, sem login e coach sem 2º fator não leem nem gravam', async () => {
    await assertFails(setDoc(uso('ana'), soma(), { merge: true }));
    await assertFails(getDocs(collection(db('ana'), 'usoTelas')));
    await assertFails(setDoc(uso(undefined), soma(), { merge: true }));
    const coachSemFator = contexto('coach', SEM_FATOR).firestore() as unknown as Firestore;
    await assertFails(setDoc(doc(coachSemFator, 'usoTelas', '2026-12-14_coach'), soma(), { merge: true }));
    await assertFails(getDocs(collection(coachSemFator, 'usoTelas')));
  });

  it('nega id fora do formato, campo extra, hora do aparelho e apagar', async () => {
    await assertFails(setDoc(uso('coach', '2026-12-14_aluno'), soma(), { merge: true }));
    await assertFails(setDoc(uso('coach', 'qualquer'), soma(), { merge: true }));
    await assertFails(setDoc(uso('coach'), soma({ uid: 'coach' }), { merge: true }));
    await assertFails(setDoc(uso('coach'), soma({ em: futuro }), { merge: true }));
    await assertFails(setDoc(uso('coach'), { telas: 'x', em: serverTimestamp() }));
    await assertSucceeds(setDoc(uso('coach'), soma(), { merge: true }));
    await assertFails(deleteDoc(uso('coach')));
  });
});

// Logs limitados por conta ativa/dia; só o coach lê e apaga; ninguém edita.
describe('logs', () => {
  const log = (uid: string | undefined, id = `${uid}_${new Date().toISOString().slice(0, 10)}_0`) => doc(db(uid), 'logs', id);
  const valido = (uid: string, extra: object = {}) => ({
    slot: 0, tipo: 'erro',
    mensagem: 'falhou ao salvar',
    tela: '/treino',
    versao: '1.0.0',
    aparelho: 'Mozilla/5.0',
    online: true,
    uid,
    em: serverTimestamp(),
    ...extra,
  });
  const semudar = () =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'logs', 'l1'), { tipo: 'erro', mensagem: 'x', uid: 'ana' }),
    );

  it('somente conta ativa ou coach com MFA cria logs', async () => {
    await assertSucceeds(setDoc(log('ana'), valido('ana')));
    await assertFails(setDoc(log('blq'), valido('blq')));
    await assertFails(setDoc(log('agu'), valido('agu')));
    await assertFails(setDoc(log('sem-perfil'), valido('sem-perfil')));
    await assertSucceeds(setDoc(log('exp'), valido('exp')));
    const coachSemFator = contexto('coach', SEM_FATOR).firestore() as unknown as Firestore;
    await assertFails(setDoc(doc(coachSemFator, 'logs', log('coach').id), valido('coach')));
  });

  it('limita os slots a 20 por conta/dia, impede regravação e data forjada', async () => {
    const dia = new Date().toISOString().slice(0, 10);
    for (let slot = 0; slot < 20; slot++) {
      await assertSucceeds(setDoc(log('ana', `ana_${dia}_${slot}`), valido('ana', { slot })));
    }
    await assertFails(setDoc(log('ana', `ana_${dia}_20`), valido('ana', { slot: 20 })));
    await assertFails(setDoc(log('ana', `ana_${dia}_-1`), valido('ana', { slot: -1 })));
    await assertFails(setDoc(log('ana'), valido('ana')));
    await assertFails(setDoc(log('ana', 'ana_2000-01-01_0'), valido('ana')));
    await assertFails(setDoc(log('ana', 'ana_2099-01-01_0'), valido('ana')));
    await assertFails(setDoc(log('ana', `ana_${dia}_0.5`), valido('ana', { slot: 0.5 })));
    await assertFails(setDoc(log('ana', `ana_${dia}_00`), valido('ana', { slot: 0 })));
    await assertFails(setDoc(log('ana', `bia_${dia}_0`), valido('ana')));
    await assertFails(setDoc(log('ana', 'aleatorio'), valido('ana')));
  });

  it('aceita todos os tipos e nega tipo desconhecido', async () => {
    for (const [slot, tipo] of ['erro', 'promessa', 'gravacao', 'carregando'].entries()) {
      const id = `ana_${new Date().toISOString().slice(0, 10)}_${slot}`;
      await assertSucceeds(setDoc(log('ana', id), valido('ana', { tipo, slot })));
    }
    await assertFails(setDoc(log('ana', `ana_${new Date().toISOString().slice(0, 10)}_4`), valido('ana', { slot: 4, tipo: 'outro' })));
  });

  it('nega sem login', () => assertFails(setDoc(log(undefined), valido('ana'))));

  it('nega campo extra e campo faltando', async () => {
    await assertFails(setDoc(log('ana'), valido('ana', { extra: 1 })));
    for (const campo of ['tipo', 'mensagem', 'tela', 'versao', 'aparelho', 'online', 'uid', 'em']) {
      const { [campo]: _fora, ...resto } = valido('ana') as Record<string, unknown>;
      await assertFails(setDoc(log('ana'), resto));
    }
  });

  it('limita tamanhos e tipos', async () => {
    await assertSucceeds(setDoc(log('ana', `ana_${new Date().toISOString().slice(0, 10)}_1`), valido('ana', { slot: 1, mensagem: 'x'.repeat(500) })));
    await assertFails(setDoc(log('ana'), valido('ana', { mensagem: 'x'.repeat(501) })));
    await assertFails(setDoc(log('ana'), valido('ana', { mensagem: 123 })));
    await assertFails(setDoc(log('ana'), valido('ana', { tela: 'x'.repeat(101) })));
    await assertFails(setDoc(log('ana'), valido('ana', { versao: 'x'.repeat(41) })));
    await assertFails(setDoc(log('ana'), valido('ana', { aparelho: 'x'.repeat(201) })));
    await assertFails(setDoc(log('ana'), valido('ana', { online: 'sim' })));
  });

  it('nega uid de outro e hora do aparelho', async () => {
    await assertFails(setDoc(log('ana'), valido('bia')));
    await assertFails(setDoc(log('ana'), valido('ana', { em: futuro })));
  });

  it('aluno não lê, não lista, não apaga e não edita', async () => {
    await semudar();
    await assertFails(getDoc(log('ana', 'l1')));
    await assertFails(getDocs(collection(db('ana'), 'logs')));
    await assertFails(deleteDoc(log('ana', 'l1')));
    await assertFails(updateDoc(log('ana', 'l1'), { mensagem: 'y' }));
  });

  it('coach lê, lista e apaga, mas não edita', async () => {
    await semudar();
    await assertSucceeds(getDoc(log('coach', 'l1')));
    await assertSucceeds(getDocs(collection(db('coach'), 'logs')));
    await assertFails(updateDoc(log('coach', 'l1'), { mensagem: 'y' }));
    await assertSucceeds(deleteDoc(log('coach', 'l1')));
    await assertSucceeds(setDoc(log('coach'), valido('coach')));
  });
});

// Ranking dos alunos (ranking/{uid}): o coach grava; aluno liberado e coach leem; o aluno só apaga o próprio.
describe('ranking', () => {
  const rk = (uid: string | undefined, id = 'ana') => doc(db(uid), 'ranking', id);
  const valido = (extra: object = {}) => ({
    nome: 'Ana', xpSemana: 40, xp4: 130, nivel: 2, treinos4: 8, volume4: 12000, sequencia: 3, recordes4: 2,
    atualizadoEm: serverTimestamp(), ...extra,
  });
  const semear = () =>
    env.withSecurityRulesDisabled(async (ctx) => {
      const admin = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(admin, 'ranking', 'ana'), { ...valido(), atualizadoEm: Timestamp.now() });
      await setDoc(doc(admin, 'ranking', 'bia'), { ...valido({ nome: 'Bia' }), atualizadoEm: Timestamp.now() });
    });

  it('aluno liberado lê um doc e a lista; não logado, vencido e bloqueado não', async () => {
    await semear();
    await assertSucceeds(getDoc(rk('bia')));
    await assertSucceeds(getDocs(collection(db('bia'), 'ranking')));
    await assertSucceeds(getDoc(rk('car'))); // vencida dentro da tolerância
    await assertFails(getDoc(rk(undefined)));
    await assertFails(getDocs(collection(db(), 'ranking')));
    await assertFails(getDoc(rk('exp')));
    await assertFails(getDoc(rk('blq')));
    await assertFails(getDoc(rk('lead'))); // lead da demo (status 'demo') não vê o ranking
  });

  it('aluno não cria nem altera ranking, nem o próprio', async () => {
    await assertFails(setDoc(rk('ana'), valido()));
    await semear();
    await assertFails(setDoc(rk('ana'), valido({ xp4: 99999 })));
    await assertFails(updateDoc(rk('ana'), { xp4: 99999 }));
    await assertFails(setDoc(rk('ana', 'bia'), valido()));
  });

  it('aluno apaga o próprio, não o de outro', async () => {
    await semear();
    await assertFails(deleteDoc(rk('ana', 'bia')));
    await assertSucceeds(deleteDoc(rk('ana')));
    await assertSucceeds(deleteDoc(rk('ana'))); // já não existe: continua permitido
  });

  const optIn = (v: boolean) =>
    env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'ana'), { rankingPublico: v });
    });

  it('coach não grava quem não ligou o opt-in (ou desligou)', async () => {
    await assertFails(setDoc(rk('coach'), valido()));
    await optIn(false);
    await assertFails(setDoc(rk('coach'), valido()));
    await assertFails(setDoc(rk('coach', 'nao-existe'), valido()));
    await assertSucceeds(deleteDoc(rk('coach')));
  });

  it('coach cria, atualiza e apaga qualquer um; sem 2º fator não grava', async () => {
    await optIn(true);
    await assertSucceeds(setDoc(rk('coach'), valido()));
    await assertSucceeds(setDoc(rk('coach'), valido({ xp4: 200 })));
    await assertSucceeds(deleteDoc(rk('coach')));
    const sem = doc(contexto('coach', SEM_FATOR).firestore() as unknown as Firestore, 'ranking', 'ana');
    await assertFails(setDoc(sem, valido()));
    await assertFails(getDoc(sem));
  });

  it('recusa campo extra, campo faltando, tipo errado, valor fora do limite e hora falsa', async () => {
    await optIn(true);
    await assertFails(setDoc(rk('coach'), valido({ email: 'a@x.com' })));
    await assertFails(setDoc(rk('coach'), valido({ checkins: 3 })));
    const { sequencia: _s, ...faltando } = valido();
    await assertFails(setDoc(rk('coach'), faltando));
    await assertFails(setDoc(rk('coach'), valido({ xp4: 1.5 })));
    await assertFails(setDoc(rk('coach'), valido({ xp4: '130' })));
    await assertFails(setDoc(rk('coach'), valido({ volume4: -1 })));
    await assertFails(setDoc(rk('coach'), valido({ xp4: 2000000 })));
    await assertFails(setDoc(rk('coach'), valido({ nome: '' })));
    await assertFails(setDoc(rk('coach'), valido({ nome: 'A'.repeat(31) })));
    await assertFails(setDoc(rk('coach'), valido({ atualizadoEm: Timestamp.fromMillis(1) })));
  });

  it('aluno liga e desliga rankingPublico no próprio perfil (também vencido), só booleano, só o seu', async () => {
    await assertSucceeds(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { rankingPublico: true }));
    await assertSucceeds(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { rankingPublico: false }));
    await assertSucceeds(updateDoc(doc(db('exp'), 'usuarios', 'exp'), { rankingPublico: true }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { rankingPublico: 'sim' }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'bia'), { rankingPublico: true }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { rankingPublico: true, status: 'ativo', papel: 'coach' }));
  });

  it('desligar apaga o ranking no mesmo lote', async () => {
    await semear();
    const f = db('ana');
    const b = writeBatch(f);
    b.update(doc(f, 'usuarios', 'ana'), { rankingPublico: false });
    b.delete(doc(f, 'ranking', 'ana'));
    await assertSucceeds(b.commit());
  });
});

// Foto de perfil (fotos/{uid}): JPEG 192x192 em data URL. Só o dono grava; dono e coach leem e apagam.
describe('fotos', () => {
  const foto = (uid: string | undefined, id = 'ana') => doc(db(uid), 'fotos', id);
  const img = 'data:image/jpeg;base64,' + 'A'.repeat(20000);
  const valida = (extra: object = {}) => ({ img, atualizadoEm: serverTimestamp(), ...extra });
  const existente = () =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'fotos', 'ana'), { img, atualizadoEm: Timestamp.now() }),
    );

  it('aluno grava, troca, lê e apaga a própria foto (de qualquer status)', async () => {
    await assertSucceeds(setDoc(foto('ana'), valida()));
    await assertSucceeds(setDoc(foto('ana'), valida()));
    await assertSucceeds(getDoc(foto('ana')));
    await assertSucceeds(deleteDoc(foto('ana')));
    await assertSucceeds(setDoc(foto('blq', 'blq'), valida()));
    await assertSucceeds(setDoc(foto('exp', 'exp'), valida()));
  });

  it('aceita img com padding e no limite de 60000 caracteres', async () => {
    await assertSucceeds(setDoc(foto('ana'), valida({ img: 'data:image/jpeg;base64,QUJD/+==' })));
    const prefixo = 'data:image/jpeg;base64,';
    await assertSucceeds(setDoc(foto('ana'), valida({ img: prefixo + 'A'.repeat(60000 - prefixo.length) })));
  });

  it('coach lê e apaga, mas não cria nem altera foto de aluno', async () => {
    await existente();
    await assertSucceeds(getDoc(foto('coach')));
    await assertFails(setDoc(foto('coach'), valida()));
    await assertFails(setDoc(foto('coach', 'bia'), valida()));
    await assertFails(updateDoc(foto('coach'), { img: 'data:image/jpeg;base64,QUJD' }));
    await assertSucceeds(deleteDoc(foto('coach')));
  });

  it('coach sem 2º fator não lê nem apaga', async () => {
    await existente();
    const c = doc(contexto('coach', SEM_FATOR).firestore() as unknown as Firestore, 'fotos', 'ana');
    await assertFails(getDoc(c));
    await assertFails(deleteDoc(c));
  });

  it('aluno não lê, grava nem apaga foto de outro', async () => {
    await existente();
    await assertFails(getDoc(foto('bia', 'ana')));
    await assertFails(setDoc(foto('bia', 'ana'), valida()));
    await assertFails(setDoc(foto('bia', 'nova'), valida()));
    await assertFails(updateDoc(foto('bia', 'ana'), { img: 'data:image/jpeg;base64,QUJD' }));
    await assertFails(deleteDoc(foto('bia', 'ana')));
  });

  it('nega img grande demais, de outro formato, ou que não é texto', async () => {
    const prefixo = 'data:image/jpeg;base64,';
    await assertFails(setDoc(foto('ana'), valida({ img: prefixo + 'A'.repeat(60001 - prefixo.length) })));
    await assertFails(setDoc(foto('ana'), valida({ img: 'data:image/png;base64,AAAA' })));
    await assertFails(setDoc(foto('ana'), valida({ img: 'data:image/svg+xml;base64,AAAA' })));
    await assertFails(setDoc(foto('ana'), valida({ img: 'data:image/svg+xml,<svg onload=alert(1)/>' })));
    await assertFails(setDoc(foto('ana'), valida({ img: 'javascript:alert(1)' })));
    await assertFails(setDoc(foto('ana'), valida({ img: 'https://x.com/a.jpg' })));
    await assertFails(setDoc(foto('ana'), valida({ img: 'data:image/jpeg;base64,' })));
    await assertFails(setDoc(foto('ana'), valida({ img: 'data:image/jpeg;base64,AA"onerror="x' })));
    await assertFails(setDoc(foto('ana'), valida({ img: ' data:image/jpeg;base64,AAAA' })));
    await assertFails(setDoc(foto('ana'), valida({ img: 123 })));
    await assertFails(setDoc(foto('ana'), valida({ img: null })));
  });

  it('nega campo extra, campo faltando e atualizadoEm que não é a hora do servidor', async () => {
    await assertFails(setDoc(foto('ana'), valida({ extra: 1 })));
    await assertFails(setDoc(foto('ana'), valida({ alunoId: 'ana' })));
    await assertFails(setDoc(foto('ana'), { img }));
    await assertFails(setDoc(foto('ana'), { atualizadoEm: serverTimestamp() }));
    await assertFails(setDoc(foto('ana'), valida({ atualizadoEm: passado })));
    await assertFails(setDoc(foto('ana'), valida({ atualizadoEm: futuro })));
    await assertFails(setDoc(foto('ana'), valida({ atualizadoEm: 'agora' })));
  });

  it('sem login: nada', async () => {
    await existente();
    await assertFails(getDoc(foto(undefined)));
    await assertFails(setDoc(foto(undefined), valida()));
    await assertFails(deleteDoc(foto(undefined)));
  });
});

// Alertas arquivados pelo coach: arquivados/{chave} = { em }. Só o coach toca.
describe('arquivados', () => {
  const arq = (uid: string | undefined, id = 'abaixo_m_ana_20000') => doc(db(uid), 'arquivados', id);
  const semCoach = (token: object) => doc(contexto('coach', token).firestore() as unknown as Firestore, 'arquivados', 'abaixo_m_ana_20000');
  const existente = () =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'arquivados', 'abaixo_m_ana_20000'), { em: Timestamp.now() }),
    );

  it('coach com 2º fator cria, lê, lista, atualiza e apaga', async () => {
    await assertSucceeds(setDoc(arq('coach'), { em: serverTimestamp() }));
    await assertSucceeds(getDoc(arq('coach')));
    await assertSucceeds(getDocs(collection(db('coach'), 'arquivados')));
    await assertSucceeds(setDoc(arq('coach'), { em: serverTimestamp() }));
    await assertSucceeds(deleteDoc(arq('coach')));
  });

  it('coach: nega chave extra, em que não é a hora do servidor e sem em', async () => {
    await assertFails(setDoc(arq('coach'), { em: serverTimestamp(), aluno: 'Ana' }));
    await assertFails(setDoc(arq('coach'), { em: passado }));
    await assertFails(setDoc(arq('coach'), { em: futuro }));
    await assertFails(setDoc(arq('coach'), {}));
  });

  it('coach sem 2º fator, aluno e anônimo: tudo negado', async () => {
    await existente();
    await assertFails(setDoc(semCoach(SEM_FATOR), { em: serverTimestamp() }));
    await assertFails(getDoc(semCoach(SEM_FATOR)));
    await assertFails(deleteDoc(semCoach(SEM_FATOR)));
    for (const uid of ['ana', undefined]) {
      await assertFails(setDoc(arq(uid), { em: serverTimestamp() }));
      await assertFails(getDoc(arq(uid)));
      await assertFails(getDocs(collection(db(uid), 'arquivados')));
      await assertFails(deleteDoc(arq(uid)));
    }
  });
});

// Vídeos de demonstração do catálogo: videos/{exercicioId}. Só o coach com 2º fator grava; aluno liberado lê o que está no ar.
describe('videos', () => {
  const vid = (uid: string | undefined, id = 'supino-reto-barra') => doc(db(uid), 'videos', id);
  const semCoach = (token: object) => doc(contexto('coach', token).firestore() as unknown as Firestore, 'videos', 'supino-reto-barra');
  const ok = (extra: object = {}) => ({ status: 'gravado', por: 'Gislane', em: serverTimestamp(), ...extra });
  const existente = () =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'videos', 'supino-reto-barra'), { status: 'gravado', por: 'Gislane', em: Timestamp.now() }),
    );

  it('coach com 2º fator marca gravado, põe no ar com link, lê, lista e volta para "A gravar"', async () => {
    await assertSucceeds(setDoc(vid('coach'), ok({ nota: 'regravar com luz melhor' })));
    await assertSucceeds(setDoc(vid('coach'), ok({ status: 'no-ar', link: 'https://youtu.be/abc' })));
    await assertSucceeds(getDoc(vid('coach')));
    await assertSucceeds(getDocs(collection(db('coach'), 'videos')));
    await assertSucceeds(deleteDoc(vid('coach')));
  });

  it('coach: nega "No ar" sem link, link sem https ou com espaço, status, id e campos inválidos', async () => {
    await assertFails(setDoc(vid('coach'), ok({ status: 'no-ar' })));
    await assertFails(setDoc(vid('coach'), ok({ link: 'http://youtu.be/abc' })));
    await assertFails(setDoc(vid('coach'), ok({ link: 'https://you tu.be' })));
    await assertFails(setDoc(vid('coach'), ok({ link: 'https://' + 'a'.repeat(300) })));
    await assertFails(setDoc(vid('coach'), ok({ nota: 'x'.repeat(141) })));
    await assertFails(setDoc(vid('coach'), ok({ status: 'gravar' })));
    await assertFails(setDoc(vid('coach'), ok({ alunoId: 'ana' })));
    await assertFails(setDoc(vid('coach'), ok({ por: '' })));
    await assertFails(setDoc(vid('coach'), ok({ em: passado })));
    await assertFails(setDoc(vid('coach', 'Supino_Reto'), ok()));
    await assertFails(setDoc(vid('coach'), { status: 'gravado', em: serverTimestamp() }));
  });

  it('coach sem 2º fator, aluno e anônimo: nada gravado; "Gravado" (fora do ar) ninguém além do coach lê', async () => {
    await existente();
    await assertFails(setDoc(semCoach(SEM_FATOR), ok()));
    await assertFails(getDoc(semCoach(SEM_FATOR)));
    await assertFails(deleteDoc(semCoach(SEM_FATOR)));
    for (const uid of ['ana', undefined]) {
      await assertFails(setDoc(vid(uid), ok()));
      await assertFails(getDoc(vid(uid)));
      await assertFails(getDocs(collection(db(uid), 'videos')));
      await assertFails(deleteDoc(vid(uid)));
    }
  });

  // #253: demonstração no cartão. O aluno liberado lê o que está "No ar", só por consulta filtrada.
  it('aluno liberado lê "No ar" (doc e consulta filtrada); sem filtro, bloqueado, vencido e anônimo: negado', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'videos', 'supino-reto-barra'), { status: 'no-ar', link: 'https://youtu.be/dQw4w9WgXcQ', por: 'Gislane', em: Timestamp.now() }),
    );
    const noAr = (uid?: string) => getDocs(query(collection(db(uid), 'videos'), where('status', '==', 'no-ar')));
    for (const uid of ['ana', 'car']) {
      await assertSucceeds(getDoc(vid(uid)));
      await assertSucceeds(noAr(uid));
      await assertFails(getDocs(collection(db(uid), 'videos')));
      await assertFails(setDoc(vid(uid), ok({ status: 'no-ar', link: 'https://youtu.be/dQw4w9WgXcQ' })));
      await assertFails(deleteDoc(vid(uid)));
    }
    for (const uid of ['exp', 'blq', 'agu', 'arq', undefined]) {
      await assertFails(getDoc(vid(uid)));
      await assertFails(noAr(uid));
    }
    await assertFails(getDoc(semCoach(SEM_FATOR))); // coach sem 2º fator não é aluno liberado
  });
});

// Vídeos privados do treino (#253): midias/{id}. Aluno envia a própria execução; coach envia orientação; ninguém de fora lê.
describe('midias', () => {
  const ID = 'AbCdEfGhIjKlMnOpQrSt';
  const ID2 = 'ZbCdEfGhIjKlMnOpQrSt';
  const mid = (uid: string | undefined, id = ID) => doc(db(uid), 'midias', id);
  const base = (extra: object = {}) => ({
    alunoId: 'ana', autor: 'ana', tipo: 'execucao', exercicioId: 'supino-reto-barra', exercicio: 'Supino Reto Barra',
    sessao: { mesoId: 'm1', semana: 1, treino: 2 }, status: 'enviando', bytes: 1000, mime: 'video/mp4', duracaoS: 12,
    respondida: false, em: serverTimestamp(), ...extra,
  });
  const orient = (extra: object = {}) => {
    const { respondida: _, ...b } = base({ autor: 'coach', tipo: 'orientacao', duracaoS: 90, ...extra }) as Record<string, unknown>;
    return b;
  };
  const semRegras = (dados: object, id = ID) =>
    env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, 'midias', id), { ...dados, em: Timestamp.now() }));

  it('aluno liberado envia a própria execução e passa para pronto; não envia por outro, nem orientação, nem longo demais', async () => {
    await assertSucceeds(setDoc(mid('ana'), base()));
    await assertSucceeds(updateDoc(mid('ana'), { status: 'pronto', prontoEm: serverTimestamp() }));
    await assertFails(updateDoc(mid('ana'), { status: 'enviando' })); // já pronto: não volta
    await assertFails(setDoc(mid('ana', ID2), base({ alunoId: 'bia' })));
    await assertFails(setDoc(mid('ana', ID2), base({ autor: 'bia' })));
    await assertFails(setDoc(mid('ana', ID2), base({ tipo: 'orientacao' })));
    await assertFails(setDoc(mid('ana', ID2), base({ duracaoS: 62 })));
    await assertFails(setDoc(mid('ana', ID2), base({ bytes: 52428801 })));
    await assertFails(setDoc(mid('ana', ID2), base({ mime: 'text/html' })));
    await assertFails(setDoc(mid('ana', ID2), base({ status: 'pronto' })));
    await assertFails(setDoc(mid('ana', ID2), base({ respondida: true })));
    await assertFails(setDoc(mid('ana', ID2), base({ link: 'https://x' })));
    await assertFails(setDoc(mid('ana', 'curto'), base()));
  });

  it('aluno vencido, bloqueado, aguardando e anônimo não enviam nem leem', async () => {
    await semRegras(base());
    for (const uid of ['exp', 'blq', 'agu', undefined]) {
      await assertFails(setDoc(mid(uid, ID2), base({ alunoId: uid ?? 'x', autor: uid ?? 'x' })));
      await assertFails(getDoc(mid(uid)));
    }
  });

  it('isolamento: outro aluno não lê, não lista, não marca pronto nem apaga', async () => {
    await semRegras(base());
    await assertFails(getDoc(mid('bia')));
    await assertFails(getDocs(query(collection(db('bia'), 'midias'), where('alunoId', '==', 'ana'))));
    await assertFails(updateDoc(mid('bia'), { status: 'pronto', prontoEm: serverTimestamp() }));
    await assertFails(deleteDoc(mid('bia')));
    await assertSucceeds(getDocs(query(collection(db('ana'), 'midias'), where('alunoId', '==', 'ana'))));
    await assertFails(getDocs(collection(db('ana'), 'midias')));
  });

  it('coach com 2º fator: orienta aluno (com ou sem envio anterior), lê a fila, marca e apaga; sem 2º fator nada', async () => {
    await semRegras(base({ status: 'pronto' }));
    await assertSucceeds(setDoc(mid('coach', ID2), orient({ respondeA: ID })));
    await assertSucceeds(setDoc(mid('coach', 'XbCdEfGhIjKlMnOpQrSt'), orient()));
    await assertFails(setDoc(mid('coach', 'YbCdEfGhIjKlMnOpQrSt'), orient({ duracaoS: 92 })));
    await assertFails(setDoc(mid('coach', 'YbCdEfGhIjKlMnOpQrSt'), orient({ alunoId: 'coach' }))); // alvo precisa ser aluno
    await assertSucceeds(getDocs(query(collection(db('coach'), 'midias'), where('tipo', '==', 'execucao'), where('respondida', '==', false))));
    await assertSucceeds(updateDoc(mid('coach'), { marcas: [{ t: 1.5, k: 'ponto', p: [0.5, 0.5] }], respondida: true, respondidaEm: serverTimestamp() }));
    await assertFails(updateDoc(mid('coach'), { status: 'enviando' }));
    await assertFails(updateDoc(mid('coach'), { marcas: Array.from({ length: 301 }, () => ({ t: 0 })) }));
    const semFator = doc(contexto('coach', SEM_FATOR).firestore() as unknown as Firestore, 'midias', ID);
    await assertFails(getDoc(semFator));
    await assertFails(updateDoc(semFator, { respondida: true }));
    await assertSucceeds(deleteDoc(mid('coach')));
  });

  it('dar acesso ao app: coach leva a orientação do presencial para a conta nova (só alunoId, só para migradoPara)', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'presv'), { papel: 'aluno', presencial: true, nome: 'P', migradoPara: 'ana' }));
    await semRegras(orient({ alunoId: 'presv', status: 'pronto' }), ID2);
    await assertFails(updateDoc(mid('coach', ID2), { alunoId: 'bia' }));
    await assertFails(updateDoc(mid('coach', ID2), { alunoId: 'ana', duracaoS: 10 }));
    await assertFails(updateDoc(mid('ana', ID2), { alunoId: 'ana' }));
    await assertSucceeds(updateDoc(mid('coach', ID2), { alunoId: 'ana' }));
    await assertSucceeds(getDoc(mid('ana', ID2)));
  });

  it('aluno vê a orientação dele, marca visto e não mexe no resto; autor cancela só enquanto envia', async () => {
    await semRegras(orient({ status: 'pronto' }), ID2);
    await assertSucceeds(getDoc(mid('ana', ID2)));
    await assertFails(getDoc(mid('bia', ID2)));
    await assertSucceeds(updateDoc(mid('ana', ID2), { vistoEm: serverTimestamp() }));
    await assertFails(updateDoc(mid('ana', ID2), { duracaoS: 10 }));
    await assertFails(updateDoc(mid('bia', ID2), { vistoEm: serverTimestamp() }));
    await assertFails(deleteDoc(mid('ana', ID2)));
    await assertSucceeds(setDoc(mid('ana'), base()));
    await assertSucceeds(deleteDoc(mid('ana')));
  });
});

// Relatório do fim do ciclo: relatorios/{mesoId}. O coach escreve; o aluno só lê depois de liberado.
describe('relatorios', () => {
  const rel = (uid: string | undefined, id = 'm_ana') => doc(db(uid), 'relatorios', id);
  const valido = (extra: object = {}) => ({
    alunoId: 'ana',
    mesoId: 'm_ana',
    comentario: 'Ótimo ciclo!',
    liberado: false,
    liberadoEm: null,
    atualizadoEm: serverTimestamp(),
    ...extra,
  });
  const existente = (aluno: string, liberado: boolean) =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'relatorios', `m_${aluno}`), {
        alunoId: aluno,
        mesoId: `m_${aluno}`,
        comentario: 'x',
        liberado,
        liberadoEm: liberado ? Timestamp.now() : null,
        atualizadoEm: Timestamp.now(),
      }),
    );
  const liberados = (uid: string) =>
    getDocs(query(collection(db(uid), 'relatorios'), where('alunoId', '==', uid), where('liberado', '==', true)));

  describe('coach', () => {
    it('cria rascunho, libera, recolhe (merge), lê, lista e apaga', async () => {
      await assertSucceeds(setDoc(rel('coach'), valido(), { merge: true }));
      await assertSucceeds(setDoc(rel('coach'), valido({ liberado: true, liberadoEm: serverTimestamp() }), { merge: true }));
      await assertSucceeds(setDoc(rel('coach'), { liberado: false, liberadoEm: null, atualizadoEm: serverTimestamp() }, { merge: true }));
      await assertSucceeds(getDoc(rel('coach')));
      await assertSucceeds(getDocs(collection(db('coach'), 'relatorios')));
      await assertSucceeds(deleteDoc(rel('coach')));
    });

    it('troca o alunoId junto com o meso (darAcessoAoApp)', async () => {
      await existente('ana', false);
      await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore() as unknown as Firestore, 'mesos', 'm_ana'), { alunoId: 'bia' }));
      await assertFails(updateDoc(rel('coach'), { alunoId: 'bia' })); // sem atualizadoEm
      await assertSucceeds(updateDoc(rel('coach'), { alunoId: 'bia', atualizadoEm: serverTimestamp() }));
    });

    it('nega campo extra, campo faltando, tipos errados e texto longo', async () => {
      await assertFails(setDoc(rel('coach'), valido({ notas: 'x' })));
      await assertFails(setDoc(rel('coach'), { alunoId: 'ana', mesoId: 'm_ana', comentario: 'x', atualizadoEm: serverTimestamp() }));
      await assertFails(setDoc(rel('coach'), valido({ comentario: 'x'.repeat(3001) })));
      await assertSucceeds(setDoc(rel('coach'), valido({ comentario: 'x'.repeat(3000) })));
      await assertFails(setDoc(rel('coach'), valido({ comentario: 5 })));
      await assertFails(setDoc(rel('coach'), valido({ liberado: 'sim' })));
      await assertFails(setDoc(rel('coach'), valido({ liberadoEm: 'ontem' })));
      await assertFails(setDoc(rel('coach'), valido({ liberado: true, liberadoEm: null })));
      await assertFails(setDoc(rel('coach'), valido({ liberado: false, liberadoEm: serverTimestamp() })));
      await assertFails(setDoc(rel('coach'), valido({ atualizadoEm: passado })));
    });

    it('nega mesoId diferente do id, aluno que não é o dono do meso e meso inexistente', async () => {
      await assertFails(setDoc(rel('coach'), valido({ mesoId: 'm_bia' })));
      await assertFails(setDoc(rel('coach'), valido({ alunoId: 'bia' })));
      await assertFails(setDoc(rel('coach', 'm_nao_existe'), valido({ mesoId: 'm_nao_existe' })));
    });

    it('coach sem 2º fator não lê nem escreve', async () => {
      await existente('ana', true);
      const r = doc(contexto('coach', SEM_FATOR).firestore() as unknown as Firestore, 'relatorios', 'm_ana');
      await assertFails(getDoc(r));
      await assertFails(setDoc(r, valido()));
      await assertFails(deleteDoc(r));
    });
  });

  describe('aluno', () => {
    it('lê o próprio relatório liberado (doc e consulta)', async () => {
      await existente('ana', true);
      await assertSucceeds(getDoc(rel('ana')));
      await assertSucceeds(liberados('ana'));
    });

    it('não lê rascunho, nem o de outro aluno, nem lista tudo', async () => {
      await existente('ana', false);
      await existente('bia', true);
      await assertFails(getDoc(rel('ana')));
      await assertFails(getDoc(rel('ana', 'm_bia')));
      await assertFails(getDocs(query(collection(db('ana'), 'relatorios'), where('alunoId', '==', 'ana'))));
      await assertFails(getDocs(collection(db('ana'), 'relatorios')));
    });

    it('vencido, bloqueado, aguardando e arquivado não leem nem o liberado', async () => {
      for (const uid of ['exp', 'blq', 'agu', 'arq']) {
        await existente(uid, true);
        await assertFails(getDoc(rel(uid, `m_${uid}`)));
        await assertFails(liberados(uid));
      }
    });

    it('nunca escreve, nem no próprio', async () => {
      await existente('ana', true);
      await assertFails(updateDoc(rel('ana'), { comentario: 'eu mesmo', atualizadoEm: serverTimestamp() }));
      await assertFails(setDoc(rel('ana', 'm_ana'), valido()));
      await assertFails(deleteDoc(rel('ana')));
      await assertFails(getDoc(rel(undefined)));
    });
  });
});

// Cardio do dia: cardios/{uid}_{AAAA-MM-DD} (dia de São Paulo) = { alunoId, dia, em, tipo?, min? }.
// Aluno liberado cria, troca (setDoc inteiro), lê e apaga os próprios; coach lê e apaga, não grava.
describe('cardios', () => {
  // Dia de São Paulo (UTC-3, sem horário de verão), deslocado em dias.
  const diaSP = (desloc = 0) => new Date(Date.now() - 3 * 3600_000 + desloc * DIA).toISOString().slice(0, 10);
  const HOJE = diaSP();
  const card = (uid: string | undefined, id = `ana_${HOJE}`) => doc(db(uid), 'cardios', id);
  const marca = (extra: object = {}, aluno = 'ana', dia = HOJE) => ({ alunoId: aluno, dia, em: serverTimestamp(), ...extra });
  const existente = (aluno = 'ana', dia = HOJE) =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'cardios', `${aluno}_${dia}`), { alunoId: aluno, dia, em: Timestamp.now() }),
    );
  const meus = (uid: string, alvo = uid) =>
    getDocs(query(collection(db(uid), 'cardios'), where('alunoId', '==', alvo)));

  describe('aluno liberado', () => {
    it('lê o doc de hoje que ainda não existe (o app abre antes de marcar)', () =>
      assertSucceeds(getDoc(card('ana'))));

    it('marca só "fez", com tipo, com minutos e com os dois', async () => {
      await assertSucceeds(setDoc(card('ana'), marca()));
      await assertSucceeds(setDoc(card('ana'), marca({ tipo: 'esteira' })));
      await assertSucceeds(setDoc(card('ana'), marca({ min: 30 })));
      await assertSucceeds(setDoc(card('ana'), marca({ tipo: 'caminhada', min: 45 })));
    });

    it('aceita todos os tipos da lista e minutos de 1 a 600', async () => {
      for (const tipo of ['caminhada', 'corrida', 'esteira', 'bicicleta', 'eliptico', 'escada', 'outro']) {
        await assertSucceeds(setDoc(card('ana'), marca({ tipo })));
      }
      await assertSucceeds(setDoc(card('ana'), marca({ min: 1 })));
      await assertSucceeds(setDoc(card('ana'), marca({ min: 600 })));
    });

    it('edita (troca o doc inteiro, inclusive tirando tipo e minutos) e apaga', async () => {
      await assertSucceeds(setDoc(card('ana'), marca({ tipo: 'corrida', min: 20 })));
      await assertSucceeds(setDoc(card('ana'), marca({ tipo: 'bicicleta', min: 40 })));
      await assertSucceeds(setDoc(card('ana'), marca()));
      await assertSucceeds(getDoc(card('ana')));
      await assertSucceeds(deleteDoc(card('ana')));
    });

    it('marca dia passado até 14 dias atrás', async () => {
      await assertSucceeds(setDoc(card('ana', `ana_${diaSP(-1)}`), marca({}, 'ana', diaSP(-1))));
      await assertSucceeds(setDoc(card('ana', `ana_${diaSP(-14)}`), marca({}, 'ana', diaSP(-14))));
    });

    it('marca amanhã (relógio do aparelho adiantado na virada do dia)', () =>
      assertSucceeds(setDoc(card('ana', `ana_${diaSP(1)}`), marca({}, 'ana', diaSP(1)))));

    it('lista os próprios (consulta por alunoId)', async () => {
      await existente('ana');
      await existente('ana', diaSP(-2));
      await existente('bia');
      await assertSucceeds(meus('ana'));
    });

    it('não lista sem filtro nem filtrando por outro aluno', async () => {
      await existente('bia');
      await assertFails(getDocs(collection(db('ana'), 'cardios')));
      await assertFails(meus('ana', 'bia'));
    });

    it('não lê, grava nem apaga o de outro aluno', async () => {
      await existente('bia');
      await assertFails(getDoc(card('ana', `bia_${HOJE}`)));
      await assertFails(getDoc(card('ana', `bia_${diaSP(-3)}`))); // nem o que ainda não existe
      await assertFails(setDoc(card('ana', `bia_${HOJE}`), marca({}, 'bia')));
      await assertFails(setDoc(card('ana', `bia_${HOJE}`), marca()));
      await assertFails(deleteDoc(card('ana', `bia_${HOJE}`)));
    });

    it('nega campo extra, campo faltando, min e tipo inválidos, em forjado e dia fora da janela', async () => {
      await assertFails(setDoc(card('ana'), marca({ nota: 'x' })));
      await assertFails(setDoc(card('ana'), { alunoId: 'ana', dia: HOJE }));
      await assertFails(setDoc(card('ana'), { alunoId: 'ana', em: serverTimestamp() }));
      await assertFails(setDoc(card('ana'), marca({ min: 0 })));
      await assertFails(setDoc(card('ana'), marca({ min: 601 })));
      await assertFails(setDoc(card('ana'), marca({ min: 30.5 })));
      await assertFails(setDoc(card('ana'), marca({ tipo: 'natação' })));
      await assertFails(setDoc(card('ana'), marca({ em: passado })));
      await assertFails(setDoc(card('ana', `ana_${diaSP(2)}`), marca({}, 'ana', diaSP(2))));
      await assertFails(setDoc(card('ana', `ana_${diaSP(-15)}`), marca({}, 'ana', diaSP(-15))));
    });

    it('nega id que não é {uid}_{dia}', async () => {
      await assertFails(setDoc(card('ana', 'ana'), marca()));
      await assertFails(setDoc(card('ana', `ana_${diaSP(-1)}`), marca()));
      await assertFails(setDoc(card('ana', `x_${HOJE}`), marca()));
    });
  });

  it('vencido, bloqueado, aguardando e arquivado: nada (nem o próprio)', async () => {
    for (const uid of ['exp', 'blq', 'agu', 'arq']) {
      await existente(uid);
      await assertFails(getDoc(card(uid, `${uid}_${HOJE}`)));
      await assertFails(meus(uid));
      await assertFails(setDoc(card(uid, `${uid}_${diaSP(-1)}`), marca({}, uid, diaSP(-1))));
      await assertFails(setDoc(card(uid, `${uid}_${HOJE}`), marca({ min: 10 }, uid)));
      await assertFails(deleteDoc(card(uid, `${uid}_${HOJE}`)));
    }
  });

  describe('coach', () => {
    it('lê, lista (todos e por aluno) e apaga', async () => {
      await existente('ana');
      await existente('bia');
      await assertSucceeds(getDoc(card('coach')));
      await assertSucceeds(getDocs(collection(db('coach'), 'cardios')));
      await assertSucceeds(meus('coach', 'ana'));
      await assertSucceeds(deleteDoc(card('coach')));
    });

    it('não cria nem altera', async () => {
      await existente('ana');
      await assertFails(setDoc(card('coach'), marca()));
      await assertFails(setDoc(card('coach', `bia_${HOJE}`), marca({}, 'bia')));
      await assertFails(setDoc(card('coach', `coach_${HOJE}`), marca({}, 'coach')));
      await assertFails(updateDoc(card('coach'), { min: 10 }));
    });

    it('sem 2º fator: não lê, não lista e não apaga', async () => {
      await existente('ana');
      const c = contexto('coach', SEM_FATOR).firestore() as unknown as Firestore;
      await assertFails(getDoc(doc(c, 'cardios', `ana_${HOJE}`)));
      await assertFails(getDocs(collection(c, 'cardios')));
      await assertFails(deleteDoc(doc(c, 'cardios', `ana_${HOJE}`)));
    });
  });

  it('sem login: nada', async () => {
    await existente('ana');
    await assertFails(getDoc(card(undefined)));
    await assertFails(getDocs(collection(db(), 'cardios')));
    await assertFails(setDoc(card(undefined), marca()));
    await assertFails(deleteDoc(card(undefined)));
  });
});

// Sua opinião: feedbacks/{id automático} = { nota, assunto, em, tipo?, texto?, alunoId?, depoimento? }.
// Aluno liberado só cria (com nome ou anônimo); só o coach lê, marca como lido e apaga.
describe('feedbacks', () => {
  const fb = (uid: string | undefined, id = 'f1') => doc(db(uid), 'feedbacks', id);
  const novo = (extra: object = {}) => ({ nota: 4, assunto: 'app', em: serverTimestamp(), ...extra });
  const existente = (extra: object = {}) =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'feedbacks', 'f1'), { nota: 4, assunto: 'app', em: Timestamp.now(), alunoId: 'ana', ...extra }),
    );

  it('aluno liberado envia com nome, anônimo, com tipo e texto, e depoimento válido', async () => {
    await assertSucceeds(setDoc(fb('ana', 'a'), novo({ alunoId: 'ana' })));
    await assertSucceeds(setDoc(fb('ana', 'b'), novo())); // anônimo: sem alunoId
    await assertSucceeds(setDoc(fb('ana', 'c'), novo({ tipo: 'sugestao', texto: 'Ótimo app' })));
    await assertSucceeds(setDoc(fb('ana', 'd'), novo({ nota: 5, alunoId: 'ana', texto: 'Amo treinar', depoimento: true })));
    await assertSucceeds(setDoc(fb('ana', 'e'), novo({ texto: 'x'.repeat(1000) })));
    for (const assunto of ['treinos', 'atendimento']) await assertSucceeds(setDoc(fb('ana', assunto), novo({ assunto })));
    for (const tipo of ['elogio', 'critica', 'problema']) await assertSucceeds(setDoc(fb('ana', tipo), novo({ tipo })));
    for (const nota of [1, 2, 3, 5]) await assertSucceeds(setDoc(fb('ana', `n${nota}`), novo({ nota })));
  });

  it('nega dados inválidos', async () => {
    const ruins = [
      novo({ alunoId: 'bia' }),
      novo({ depoimento: true, texto: 'ok', nota: 5 }), // sem nome
      novo({ depoimento: true, alunoId: 'ana', texto: 'ok', nota: 4 }),
      novo({ depoimento: true, alunoId: 'ana', nota: 5 }), // sem texto
      novo({ depoimento: false, alunoId: 'ana', nota: 5, texto: 'ok' }),
      novo({ nota: 0 }), novo({ nota: 6 }), novo({ nota: 3.5 }), novo({ nota: '5' }),
      novo({ texto: 'x'.repeat(1001) }), novo({ texto: '' }), novo({ texto: 7 }),
      novo({ assunto: 'outro' }), novo({ tipo: 'outro' }),
      novo({ extra: 1 }),
      novo({ lido: true }),
      novo({ em: passado }),
      { nota: 4, em: serverTimestamp() }, { nota: 4, assunto: 'app' }, { assunto: 'app', em: serverTimestamp() },
    ];
    for (const [i, d] of ruins.entries()) await assertFails(setDoc(fb('ana', `r${i}`), d));
  });

  it('aluno nunca lê, lista, edita nem apaga (nem o próprio)', async () => {
    await existente();
    await assertFails(getDoc(fb('ana')));
    await assertFails(getDocs(collection(db('ana'), 'feedbacks')));
    await assertFails(getDocs(query(collection(db('ana'), 'feedbacks'), where('alunoId', '==', 'ana'))));
    await assertFails(updateDoc(fb('ana'), { lido: true }));
    await assertFails(deleteDoc(fb('ana')));
  });

  it('vencido, bloqueado, aguardando e arquivado não enviam', async () => {
    for (const uid of ['exp', 'blq', 'agu', 'arq']) {
      await assertFails(setDoc(fb(uid, uid), novo()));
      await assertFails(setDoc(fb(uid, uid), novo({ alunoId: uid })));
    }
  });

  it('sem login e login anônimo do Firebase: nada', async () => {
    await existente();
    const anon = contexto('anon1', { firebase: { sign_in_provider: 'anonymous' } }).firestore() as unknown as Firestore;
    for (const c of [db(), anon]) {
      await assertFails(setDoc(doc(c, 'feedbacks', 'x'), novo()));
      await assertFails(getDoc(doc(c, 'feedbacks', 'f1')));
      await assertFails(getDocs(collection(c, 'feedbacks')));
    }
  });

  describe('coach', () => {
    it('lê, lista, marca lido e apaga', async () => {
      await existente();
      await assertSucceeds(getDoc(fb('coach')));
      await assertSucceeds(getDocs(collection(db('coach'), 'feedbacks')));
      await assertSucceeds(updateDoc(fb('coach'), { lido: true }));
      await assertSucceeds(updateDoc(fb('coach'), { lido: false }));
      await assertSucceeds(deleteDoc(fb('coach')));
    });

    it('só muda `lido`: nada além, e `lido` tem de ser booleano', async () => {
      await existente();
      await assertFails(updateDoc(fb('coach'), { lido: 'sim' }));
      await assertFails(updateDoc(fb('coach'), { nota: 1 }));
      await assertFails(updateDoc(fb('coach'), { texto: 'editado' }));
      await assertFails(updateDoc(fb('coach'), { lido: true, nota: 1 }));
      await assertFails(updateDoc(fb('coach'), { alunoId: 'bia' }));
    });

    it('não cria', () => assertFails(setDoc(fb('coach', 'novo'), novo())));

    it('sem 2º fator: não lê, não lista, não edita e não apaga', async () => {
      await existente();
      const c = contexto('coach', SEM_FATOR).firestore() as unknown as Firestore;
      await assertFails(getDoc(doc(c, 'feedbacks', 'f1')));
      await assertFails(getDocs(collection(c, 'feedbacks')));
      await assertFails(updateDoc(doc(c, 'feedbacks', 'f1'), { lido: true }));
      await assertFails(deleteDoc(doc(c, 'feedbacks', 'f1')));
    });
  });
});

// Report do beta: reports/{id automático} = { tipo, tela, versao, aparelho, prints, autorId, papel, em, texto? }.
// Aluno liberado e coach criam o próprio (prints JPEG em data URL, até 3); só o coach lê, marca lido e apaga.
describe('reports', () => {
  const rp = (uid: string | undefined, id = 'r1') => doc(db(uid), 'reports', id);
  const PRINT = 'data:image/jpeg;base64,' + 'A'.repeat(100);
  const novo = (uid = 'ana', extra: object = {}) => ({
    tipo: 'bug', tela: '#/treino', versao: '2026-12-14 12:00', aparelho: 'Mozilla/5.0', prints: [PRINT],
    autorId: uid, papel: uid === 'coach' ? 'coach' : 'aluno', em: serverTimestamp(), ...extra,
  });
  const existente = () =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'reports', 'r1'), { ...novo(), em: Timestamp.now() }),
    );

  it('aluno liberado e coach enviam o próprio, com print, texto ou os dois', async () => {
    await assertSucceeds(setDoc(rp('ana', 'a'), novo()));
    await assertSucceeds(setDoc(rp('ana', 'b'), novo('ana', { prints: [], texto: 'Travou ao salvar' })));
    await assertSucceeds(setDoc(rp('ana', 'c'), novo('ana', { prints: [PRINT, PRINT, PRINT], texto: 'x'.repeat(1000) })));
    for (const tipo of ['tela', 'ideia']) await assertSucceeds(setDoc(rp('ana', tipo), novo('ana', { tipo })));
    await assertSucceeds(setDoc(rp('coach', 'k'), novo('coach')));
  });

  it('nega dados inválidos', async () => {
    const ruins = [
      novo('bia'), // autor de outra pessoa
      novo('ana', { papel: 'coach' }),
      novo('ana', { prints: [] }), // sem print nem texto
      novo('ana', { prints: [PRINT, PRINT, PRINT, PRINT] }),
      novo('ana', { prints: ['data:image/png;base64,AAAA'] }),
      novo('ana', { prints: ['https://exemplo.com/a.jpg'] }),
      novo('ana', { prints: [PRINT, 7] }),
      novo('ana', { prints: ['data:image/jpeg;base64,' + 'A'.repeat(280000)] }),
      novo('ana', { prints: 'x' }),
      novo('ana', { tipo: 'outro' }),
      novo('ana', { texto: '' }), novo('ana', { texto: 'x'.repeat(1001) }), novo('ana', { texto: 7 }),
      novo('ana', { tela: 'x'.repeat(101) }), novo('ana', { versao: 'x'.repeat(41) }), novo('ana', { aparelho: 'x'.repeat(201) }),
      novo('ana', { lido: true }), novo('ana', { extra: 1 }),
      novo('ana', { em: passado }),
    ];
    for (const [i, d] of ruins.entries()) await assertFails(setDoc(rp('ana', `r${i}`), d));
  });

  it('aluno nunca lê, lista, edita nem apaga (nem o próprio)', async () => {
    await existente();
    await assertFails(getDoc(rp('ana')));
    await assertFails(getDocs(collection(db('ana'), 'reports')));
    await assertFails(getCountFromServer(collection(db('ana'), 'reports')));
    await assertFails(updateDoc(rp('ana'), { lido: true }));
    await assertFails(deleteDoc(rp('ana')));
  });

  it('vencido, bloqueado, aguardando e sem login: não enviam', async () => {
    for (const uid of ['exp', 'blq', 'agu']) await assertFails(setDoc(rp(uid, uid), novo(uid)));
    await assertFails(setDoc(rp(undefined, 'x'), novo('ana')));
  });

  it('coach lê, lista, marca lido e apaga; só muda `lido`', async () => {
    await existente();
    await assertSucceeds(getDocs(collection(db('coach'), 'reports')));
    // Selo de não lidos: só contagem (total e lidos), sem baixar os prints.
    await assertSucceeds(getCountFromServer(query(collection(db('coach'), 'reports'), where('lido', '==', true))));
    await assertSucceeds(updateDoc(rp('coach'), { lido: true }));
    await assertFails(updateDoc(rp('coach'), { lido: 'sim' }));
    await assertFails(updateDoc(rp('coach'), { texto: 'editado' }));
    await assertSucceeds(deleteDoc(rp('coach')));
  });

  it('coach sem 2º fator: não lê nem envia', async () => {
    await existente();
    const c = contexto('coach', SEM_FATOR).firestore() as unknown as Firestore;
    await assertFails(getDoc(doc(c, 'reports', 'r1')));
    await assertFails(setDoc(doc(c, 'reports', 'k2'), novo('coach')));
  });
});

// Avaliação física (dado de saúde): avaliacoes/{id automático}. Só o coach grava; o aluno lê a própria liberada.
describe('avaliacoes', () => {
  const av = (uid: string | undefined, id = 'av_ana') => doc(db(uid), 'avaliacoes', id);
  const valida = (extra: object = {}) => ({
    alunoId: 'ana',
    data: '2026-11-09',
    pesoKg: 80.5,
    comentario: '',
    liberado: false,
    liberadoEm: null,
    atualizadoEm: serverTimestamp(),
    ...extra,
  });
  const completa = () =>
    valida({
      alturaCm: 180,
      sexo: 'M',
      idade: 30,
      perimetros: { cintura: 87, quadril: 100, bracoD: 36 },
      dobras: { peitoral: 10, axilar: 12, triceps: 11, subescapular: 14, abdominal: 20, suprailiaca: 16, coxa: 15 },
      bio: { gorduraPct: 18.2, massaMuscularKg: 38, visceral: 7 },
      comentario: 'Boa evolução!',
    });
  const existente = (aluno: string, liberado: boolean) =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'avaliacoes', `av_${aluno}`), {
        alunoId: aluno,
        data: '2026-11-09',
        pesoKg: 70,
        comentario: 'x',
        liberado,
        liberadoEm: liberado ? Timestamp.now() : null,
        atualizadoEm: Timestamp.now(),
      }),
    );
  const liberadas = (uid: string) =>
    getDocs(query(collection(db(uid), 'avaliacoes'), where('alunoId', '==', uid), where('liberado', '==', true)));

  describe('coach', () => {
    it('cria rascunho (só o obrigatório e completa), libera, recolhe, lê, lista e apaga', async () => {
      await assertSucceeds(setDoc(av('coach'), valida()));
      await assertSucceeds(setDoc(av('coach'), completa()));
      await assertSucceeds(setDoc(av('coach'), { ...completa(), liberado: true, liberadoEm: serverTimestamp() }));
      await assertSucceeds(updateDoc(av('coach'), { liberado: false, liberadoEm: null, atualizadoEm: serverTimestamp() }));
      await assertSucceeds(getDoc(av('coach')));
      await assertSucceeds(getDocs(collection(db('coach'), 'avaliacoes')));
      await assertSucceeds(getDocs(query(collection(db('coach'), 'avaliacoes'), where('data', '>=', '2026-10-01'))));
      await assertSucceeds(deleteDoc(av('coach')));
    });

    it('troca o alunoId (darAcessoAoApp), mas só com atualizadoEm do servidor', async () => {
      await existente('ana', true);
      await assertFails(updateDoc(av('coach'), { alunoId: 'bia' }));
      await assertSucceeds(updateDoc(av('coach'), { alunoId: 'bia', atualizadoEm: serverTimestamp() }));
    });

    it('nega aluno que não existe e avaliação do próprio coach', async () => {
      await assertFails(setDoc(av('coach'), valida({ alunoId: 'fantasma' })));
      await assertFails(setDoc(av('coach'), valida({ alunoId: 'coach' })));
      await assertFails(setDoc(av('coach'), valida({ alunoId: 5 })));
    });

    it('nega campo extra, campo faltando e tipos errados', async () => {
      await assertFails(setDoc(av('coach'), valida({ foto: 'data:image/jpeg;base64,AAAA' })));
      await assertFails(setDoc(av('coach'), { alunoId: 'ana', data: '2026-11-09', comentario: '', liberado: false, liberadoEm: null, atualizadoEm: serverTimestamp() }));
      await assertFails(setDoc(av('coach'), valida({ data: '09/11/2026' })));
      await assertFails(setDoc(av('coach'), valida({ data: 20261109 })));
      await assertFails(setDoc(av('coach'), valida({ comentario: 'x'.repeat(3001) })));
      await assertSucceeds(setDoc(av('coach'), valida({ comentario: 'x'.repeat(3000) })));
      await assertFails(setDoc(av('coach'), valida({ liberado: 'sim' })));
      await assertFails(setDoc(av('coach'), valida({ liberado: true, liberadoEm: null })));
      await assertFails(setDoc(av('coach'), valida({ liberado: false, liberadoEm: serverTimestamp() })));
      await assertFails(setDoc(av('coach'), valida({ atualizadoEm: passado })));
    });

    it('nega peso, altura, idade e sexo fora da faixa', async () => {
      for (const extra of [
        { pesoKg: 19 }, { pesoKg: 301 }, { pesoKg: '80' },
        { alturaCm: 99 }, { alturaCm: 251 }, { alturaCm: '180' },
        { idade: 9 }, { idade: 101 }, { idade: 30.5 },
        { sexo: 'X' }, { sexo: 1 },
      ])
        await assertFails(setDoc(av('coach'), valida(extra)));
      await assertSucceeds(setDoc(av('coach'), valida({ pesoKg: 20, alturaCm: 250, idade: 100, sexo: 'F' })));
    });

    it('nega mapa com chave desconhecida ou que não é mapa', async () => {
      await assertFails(setDoc(av('coach'), valida({ perimetros: { pescoco: 40 } })));
      await assertFails(setDoc(av('coach'), valida({ dobras: { peito: 8 } })));
      await assertFails(setDoc(av('coach'), valida({ dobras2: { peito: 8 } })));
      await assertFails(setDoc(av('coach'), valida({ perimetros2: { pescoco: 40 } })));
      await assertFails(setDoc(av('coach'), valida({ bio: { agua: 55 } })));
      await assertFails(setDoc(av('coach'), valida({ perimetros: 'cintura 80' })));
      await assertFails(setDoc(av('coach'), valida({ dobras: [10, 12] })));
      await assertSucceeds(setDoc(av('coach'), valida({ perimetros: {}, dobras: {}, bio: {} })));
    });

    it('dobras de bíceps e panturrilha, 2ª medida (ETM) e equação escolhida', async () => {
      await assertSucceeds(setDoc(av('coach'), valida({ dobras: { biceps: 8, panturrilha: 12 } })));
      await assertSucceeds(setDoc(av('coach'), valida({ dobras: { triceps: 11 }, dobras2: { triceps: 11.5 }, perimetros: { cintura: 87 }, perimetros2: { cintura: 87.3 } })));
      for (const eq of ['jp7', 'jp3', 'dw', 'slaughter']) await assertSucceeds(setDoc(av('coach'), valida({ equacao: eq })));
      await assertFails(setDoc(av('coach'), valida({ equacao: 'petroski' })));
      await assertFails(setDoc(av('coach'), valida({ dobras2: [10] })));
      // 3ª e 4ª medida (mesmas chaves); a 5ª não existe.
      await assertSucceeds(setDoc(av('coach'), valida({ dobras: { triceps: 10 }, dobras2: { triceps: 12 }, dobras3: { triceps: 10.2 }, dobras4: { triceps: 10.1 }, perimetros3: { cintura: 87 }, perimetros4: { cintura: 87.1 } })));
      await assertFails(setDoc(av('coach'), valida({ dobras3: { peito: 8 } })));
      await assertFails(setDoc(av('coach'), valida({ perimetros4: { pescoco: 40 } })));
      await assertFails(setDoc(av('coach'), valida({ dobras5: { triceps: 10 } })));
    });

    it('lipedema: só braços e/ou pernas, em lista de até 2', async () => {
      await assertSucceeds(setDoc(av('coach'), valida({ lipedema: ['bracos'] })));
      await assertSucceeds(setDoc(av('coach'), valida({ lipedema: ['bracos', 'pernas'] })));
      await assertSucceeds(setDoc(av('coach'), valida({ lipedema: [] })));
      for (const lipedema of [['rosto'], ['bracos', 'pernas', 'bracos'], 'pernas', 'bracos', true, [1], { bracos: true }])
        await assertFails(setDoc(av('coach'), valida({ lipedema })));
    });

    it('coach sem 2º fator não lê nem escreve', async () => {
      await existente('ana', true);
      const r = doc(contexto('coach', SEM_FATOR).firestore() as unknown as Firestore, 'avaliacoes', 'av_ana');
      await assertFails(getDoc(r));
      await assertFails(setDoc(r, valida()));
      await assertFails(deleteDoc(r));
    });
  });

  describe('aluno', () => {
    it('lê a própria avaliação liberada (doc e consulta)', async () => {
      await existente('ana', true);
      await assertSucceeds(getDoc(av('ana')));
      await assertSucceeds(liberadas('ana'));
    });

    it('não lê rascunho, nem a de outro aluno, nem lista tudo', async () => {
      await existente('ana', false);
      await existente('bia', true);
      await assertFails(getDoc(av('ana')));
      await assertFails(getDoc(av('ana', 'av_bia')));
      await assertFails(getDocs(query(collection(db('ana'), 'avaliacoes'), where('alunoId', '==', 'ana'))));
      await assertFails(getDocs(query(collection(db('ana'), 'avaliacoes'), where('alunoId', '==', 'bia'), where('liberado', '==', true))));
      await assertFails(getDocs(query(collection(db('ana'), 'avaliacoes'), where('liberado', '==', true))));
      await assertFails(getDocs(collection(db('ana'), 'avaliacoes')));
    });

    it('vencido, bloqueado, aguardando e arquivado não leem nem a liberada', async () => {
      for (const uid of ['exp', 'blq', 'agu', 'arq']) {
        await existente(uid, true);
        await assertFails(getDoc(av(uid, `av_${uid}`)));
        await assertFails(liberadas(uid));
      }
    });

    it('nunca escreve nem apaga, nem a própria', async () => {
      await existente('ana', true);
      await assertFails(updateDoc(av('ana'), { pesoKg: 60, atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(av('ana'), { comentario: 'eu mesmo', atualizadoEm: serverTimestamp() }));
      await assertFails(setDoc(av('ana', 'nova'), valida()));
      await assertFails(deleteDoc(av('ana')));
    });

    it('sem login não lê nem escreve', async () => {
      await existente('ana', true);
      await assertFails(getDoc(av(undefined)));
      await assertFails(getDocs(collection(db(), 'avaliacoes')));
      await assertFails(setDoc(av(undefined, 'nova'), valida()));
    });
  });
});

// Anamnese (dado de saúde): anamneses/{id automático}. Primeira coleção de saúde que o ALUNO cria.
// Uma versão nova por envio; o aluno não altera nem apaga. Chaves e limites: src/lib/anamnese.ts.
describe('anamneses', () => {
  const an = (uid: string | undefined, id = 'an_ana') => doc(db(uid), 'anamneses', id);
  const respostas = (extra: object = {}) => ({
    coracao: false, dorPeito: false, tontura: false, doencaCronica: false,
    remedio: false, ossoArticulacao: false, supervisaoMedica: false, declaracao: true,
    ...extra,
  });
  const nova = (extra: object = {}, r: object = {}) => ({
    alunoId: 'ana',
    versao: 1,
    origem: 'aluno',
    r: respostas(r),
    em: serverTimestamp(),
    atualizadoEm: serverTimestamp(),
    ...extra,
  });
  const existente = (aluno: string, id = `an_${aluno}`) =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'anamneses', id), {
        alunoId: aluno, versao: 1, origem: 'aluno', r: respostas(), em: Timestamp.now(), atualizadoEm: Timestamp.now(),
      }),
    );
  const minhas = (uid: string) => getDocs(query(collection(db(uid), 'anamneses'), where('alunoId', '==', uid)));

  describe('aluno', () => {
    it('cria a própria (mínima e completa), lê pelo id e pela consulta alunoId == uid', async () => {
      await assertSucceeds(setDoc(an('ana', 'a1'), nova()));
      await assertSucceeds(
        setDoc(an('ana', 'a2'), nova({}, {
          doencaCronica: true, parqQual: 'Pressão alta', gestante: 'naoSeAplica', cirurgia12m: false, fuma: true,
          dores: ['ombro', 'joelho'], lesoes: 'Menisco 2019', sono: '5a7', trabalho: 'emPe', estresse: 'alto',
          objetivo: 'saude', experiencia: 'nunca', tempoParado: 'mais1a', diasSemana: 3, minutos: 'ate30',
          outrasAtividades: 'Pilates', algoMais: '', responsavelConfirmou: true,
        })),
      );
      await assertSucceeds(getDoc(an('ana', 'a1')));
      await assertSucceeds(minhas('ana'));
    });

    it('aceita os limites de texto e número (texto conta caracteres, não bytes)', async () => {
      await assertSucceeds(setDoc(an('ana', 'a1'), nova({}, { parqQual: 'é'.repeat(500), algoMais: 'x'.repeat(1000), diasSemana: 7, dores: [] })));
      await assertSucceeds(setDoc(an('ana', 'a2'), nova({}, { diasSemana: 1, outrasAtividades: 'x'.repeat(300), lesoes: 'x'.repeat(500) })));
    });

    it('nega PAR-Q faltando, declaração falsa ou faltando, responsável falso', async () => {
      const { coracao: _c, ...semCoracao } = respostas();
      const { declaracao: _d, ...semDeclaracao } = respostas();
      await assertFails(setDoc(an('ana', 'x'), { ...nova(), r: semCoracao }));
      await assertFails(setDoc(an('ana', 'x'), { ...nova(), r: semDeclaracao }));
      await assertFails(setDoc(an('ana', 'x'), nova({}, { declaracao: false })));
      await assertFails(setDoc(an('ana', 'x'), nova({}, { declaracao: 'sim' })));
      await assertFails(setDoc(an('ana', 'x'), nova({}, { responsavelConfirmou: false })));
    });

    it('nega tipo, opção, lista, texto e número inválidos', async () => {
      for (const r of [
        { coracao: 'nao' }, { fuma: 1 }, { gestante: 'talvez' }, { sono: 8 },
        { dores: ['nariz'] }, { dores: 'ombro' }, { dores: Array(10).fill('ombro') },
        { parqQual: 'x'.repeat(501) }, { lesoes: 5 }, { outrasAtividades: 'x'.repeat(301) }, { algoMais: 'x'.repeat(1001) },
        { diasSemana: 0 }, { diasSemana: 8 }, { diasSemana: 3.5 }, { diasSemana: '3' },
        { hack: true },
      ])
        await assertFails(setDoc(an('ana', 'x'), nova({}, r)));
    });

    it('nega documento malformado: campo a mais/faltando, origem, versão, r, horas forjadas', async () => {
      const { em: _e, ...semEm } = nova();
      await assertFails(setDoc(an('ana', 'x'), semEm));
      await assertFails(setDoc(an('ana', 'x'), nova({ obsCoach: 'eu' })));
      await assertFails(setDoc(an('ana', 'x'), nova({ vistaEm: serverTimestamp() })));
      await assertFails(setDoc(an('ana', 'x'), nova({ extra: 1 })));
      await assertFails(setDoc(an('ana', 'x'), nova({ origem: 'coach' })));
      await assertFails(setDoc(an('ana', 'x'), nova({ versao: 0 })));
      await assertFails(setDoc(an('ana', 'x'), nova({ versao: '1' })));
      await assertFails(setDoc(an('ana', 'x'), nova({ r: 'tudo ok' })));
      await assertFails(setDoc(an('ana', 'x'), nova({ em: passado })));
      await assertFails(setDoc(an('ana', 'x'), nova({ atualizadoEm: futuro })));
    });

    it('não altera nem apaga a própria', async () => {
      await existente('ana');
      await assertFails(updateDoc(an('ana'), { 'r.fuma': true, atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(an('ana'), { obsCoach: 'x', atualizadoEm: serverTimestamp() }));
      await assertFails(setDoc(an('ana'), nova()));
      await assertFails(deleteDoc(an('ana')));
    });

    it('não grava liberadoEm (nem ao criar nem ao atualizar)', async () => {
      await assertFails(setDoc(an('ana', 'x'), nova({ liberadoEm: serverTimestamp() })));
      await existente('ana');
      await assertFails(updateDoc(an('ana'), { liberadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() }));
    });

    it('não lê a de outro aluno nem lista tudo', async () => {
      await existente('bia');
      await assertFails(getDoc(an('ana', 'an_bia')));
      await assertFails(getDocs(query(collection(db('ana'), 'anamneses'), where('alunoId', '==', 'bia'))));
      await assertFails(getDocs(collection(db('ana'), 'anamneses')));
    });

    it('vencido, bloqueado, aguardando e arquivado não leem nem criam', async () => {
      for (const uid of ['exp', 'blq', 'agu', 'arq']) {
        await existente(uid);
        await assertFails(getDoc(an(uid, `an_${uid}`)));
        await assertFails(minhas(uid));
        await assertFails(setDoc(an(uid, 'x'), nova({ alunoId: uid })));
      }
    });

    it('sem login não lê nem escreve', async () => {
      await existente('ana');
      await assertFails(getDoc(an(undefined)));
      await assertFails(getDocs(collection(db(), 'anamneses')));
      await assertFails(setDoc(an(undefined, 'x'), nova()));
    });
  });

  describe('coach', () => {
    it('lê, lista, cria pelo aluno (com anotação), anota, marca vista, troca o aluno e apaga', async () => {
      await existente('ana');
      await assertSucceeds(getDoc(an('coach')));
      await assertSucceeds(getDocs(collection(db('coach'), 'anamneses')));
      await assertSucceeds(setDoc(an('coach', 'c1'), nova({ origem: 'coach' })));
      await assertSucceeds(setDoc(an('coach', 'c2'), nova({ origem: 'coach', obsCoach: 'Lançada no presencial', vistaEm: serverTimestamp() })));
      await assertSucceeds(updateDoc(an('coach'), { obsCoach: 'x'.repeat(2000), atualizadoEm: serverTimestamp() }));
      await assertSucceeds(updateDoc(an('coach'), { vistaEm: serverTimestamp(), atualizadoEm: serverTimestamp() }));
      await assertSucceeds(updateDoc(an('coach'), { alunoId: 'bia', atualizadoEm: serverTimestamp() }));
      await assertSucceeds(deleteDoc(an('coach')));
    });

    it('liberadoEm: só com a hora do servidor; do aparelho é negado', async () => {
      await existente('ana');
      await assertSucceeds(updateDoc(an('coach'), { liberadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(an('coach'), { liberadoEm: passado, atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(an('coach'), { liberadoEm: Timestamp.now(), atualizadoEm: serverTimestamp() }));
    });

    it('nega mexer nas respostas, na origem, na versão ou nas horas', async () => {
      await existente('ana');
      await assertFails(updateDoc(an('coach'), { 'r.fuma': true, atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(an('coach'), { r: respostas({ coracao: true }), atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(an('coach'), { origem: 'coach', atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(an('coach'), { versao: 2, atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(an('coach'), { em: serverTimestamp(), atualizadoEm: serverTimestamp() }));
    });

    it('nega anotação longa, vista forjada, sem atualizadoEm do servidor, aluno que não existe', async () => {
      await existente('ana');
      await assertFails(updateDoc(an('coach'), { obsCoach: 'x'.repeat(2001), atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(an('coach'), { obsCoach: 5, atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(an('coach'), { vistaEm: passado, atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(an('coach'), { obsCoach: 'x' }));
      await assertFails(updateDoc(an('coach'), { alunoId: 'fantasma', atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(an('coach'), { alunoId: 'coach', atualizadoEm: serverTimestamp() }));
      await assertFails(setDoc(an('coach', 'x'), nova({ origem: 'coach', alunoId: 'fantasma' })));
      await assertFails(setDoc(an('coach', 'x'), nova({ origem: 'aluno' })));
      await assertFails(setDoc(an('coach', 'x'), nova({ origem: 'coach' }, { declaracao: false })));
      await assertFails(setDoc(an('coach', 'x'), nova({ origem: 'coach', em: passado })));
    });

    it('coach sem 2º fator não lê, não cria, não anota, não apaga', async () => {
      await existente('ana');
      const d = contexto('coach', SEM_FATOR).firestore() as unknown as Firestore;
      await assertFails(getDoc(doc(d, 'anamneses', 'an_ana')));
      await assertFails(getDocs(collection(d, 'anamneses')));
      await assertFails(setDoc(doc(d, 'anamneses', 'x'), nova({ origem: 'coach' })));
      await assertFails(updateDoc(doc(d, 'anamneses', 'an_ana'), { obsCoach: 'x', atualizadoEm: serverTimestamp() }));
      await assertFails(deleteDoc(doc(d, 'anamneses', 'an_ana')));
    });
  });
});

// Pausa por saúde (PAR-Q com "sim" grave): pausasParq/{uid}. Criada no mesmo lote da anamnese; só o coach apaga.
describe('pausa por saúde (PAR-Q)', () => {
  const pausa = (uid: string | undefined, id = 'ana') => doc(db(uid), 'pausasParq', id);
  const resp = (extra: object = {}) => ({
    coracao: false, dorPeito: false, tontura: false, doencaCronica: false,
    remedio: false, ossoArticulacao: false, supervisaoMedica: false, declaracao: true, ...extra,
  });
  const anamnese = (uid: string, r: object = {}) => ({
    alunoId: uid, versao: 1, origem: 'aluno', r: resp(r), em: serverTimestamp(), atualizadoEm: serverTimestamp(),
  });
  const aniv = (uid: string | undefined, id: string) => doc(db(uid), 'anamneses', id);
  const comPausa = (uid = 'ana') =>
    env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, 'pausasParq', uid), { alunoId: uid }));
  const GRAVES = ['coracao', 'dorPeito', 'tontura', 'supervisaoMedica'];

  it('sem pausa o aluno lê o meso e grava registro', async () => {
    await assertSucceeds(getDoc(doc(db('ana'), 'mesos', 'm_ana')));
    await assertSucceeds(getDocs(query(collection(db('ana'), 'mesos'), where('alunoId', '==', 'ana'))));
    await assertSucceeds(updateDoc(reg('ana', 'm_ana_s01_t1'), { 'cargas.sup.s2': 50, atualizadoEm: serverTimestamp() }));
  });

  it('com pausa o aluno não lê mesos nem grava registros (novo ou existente)', async () => {
    await comPausa();
    await assertFails(getDoc(doc(db('ana'), 'mesos', 'm_ana')));
    await assertFails(getDocs(query(collection(db('ana'), 'mesos'), where('alunoId', '==', 'ana'))));
    await assertFails(updateDoc(reg('ana', 'm_ana_s01_t1'), { 'cargas.sup.s2': 50, atualizadoEm: serverTimestamp() }));
    await assertFails(setDoc(reg('ana', 'm_ana_s01_t2'), { ...registro('ana', 1, 2), atualizadoEm: serverTimestamp() }));
    // A pausa de uma aluna não afeta a outra.
    await assertSucceeds(getDoc(doc(db('bia'), 'mesos', 'm_bia')));
  });

  it('o coach segue lendo mesos e registros de aluno pausado', async () => {
    await comPausa();
    await assertSucceeds(getDoc(doc(db('coach'), 'mesos', 'm_ana')));
    await assertSucceeds(getDoc(reg('coach', 'm_ana_s01_t1')));
    await assertSucceeds(updateDoc(reg('coach', 'm_ana_s01_t1'), { 'cargas.sup.s2': 50, atualizadoEm: serverTimestamp() }));
  });

  it('anamnese com "sim" grave só entra junto da pausa, no mesmo lote', async () => {
    for (const k of GRAVES) {
      await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore() as unknown as Firestore, 'pausasParq', 'ana')));
      await assertFails(setDoc(aniv('ana', `sem_${k}`), anamnese('ana', { [k]: true })));
      const f = db('ana');
      const b = writeBatch(f);
      b.set(doc(f, 'anamneses', `com_${k}`), anamnese('ana', { [k]: true }));
      b.set(doc(f, 'pausasParq', 'ana'), { alunoId: 'ana' });
      await assertSucceeds(b.commit());
    }
  });

  it('pausa gravada em outro momento não vale: a regra olha o lote', async () => {
    await assertSucceeds(setDoc(pausa('ana'), { alunoId: 'ana' }));
    await assertSucceeds(setDoc(aniv('ana', 'ja_existia'), anamnese('ana', { coracao: true }))); // pausa já existe depois da gravação
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'ana'), usuarios.ana));
    await assertFails(setDoc(aniv('ana', 'sem_pausa'), anamnese('ana', { coracao: true })));
  });

  it('anamnese sem "sim" grave (ou só "sim" leve) não exige pausa', async () => {
    await assertSucceeds(setDoc(aniv('ana', 'leve'), anamnese('ana', { doencaCronica: true, remedio: true, ossoArticulacao: true })));
    await assertSucceeds(setDoc(aniv('bia', 'tudo_nao'), anamnese('bia')));
  });

  it('lote com pausa de outro aluno não serve; pausa só com alunoId igual ao uid', async () => {
    const f = db('ana');
    const b = writeBatch(f);
    b.set(doc(f, 'anamneses', 'x'), anamnese('ana', { tontura: true }));
    b.set(doc(f, 'pausasParq', 'bia'), { alunoId: 'bia' });
    await assertFails(b.commit());
    await assertFails(setDoc(pausa('ana', 'bia'), { alunoId: 'bia' }));
    await assertFails(setDoc(pausa('ana'), { alunoId: 'bia' }));
    await assertFails(setDoc(pausa('ana'), { alunoId: 'ana', extra: 1 }));
  });

  it('aluno não apaga nem altera a própria pausa; regravar igual é inofensivo', async () => {
    await comPausa();
    await assertFails(deleteDoc(pausa('ana')));
    await assertFails(updateDoc(pausa('ana'), { alunoId: 'bia' }));
    await assertFails(updateDoc(pausa('ana'), { liberada: true }));
    await assertSucceeds(setDoc(pausa('ana'), { alunoId: 'ana' }));
    await assertFails(getDoc(doc(db('ana'), 'mesos', 'm_ana')));
  });

  it('aluno lê só a própria pausa; outros alunos e anônimo não', async () => {
    await comPausa();
    await assertSucceeds(getDoc(pausa('ana')));
    await assertFails(getDoc(pausa('bia', 'ana')));
    await assertFails(getDoc(pausa(undefined)));
  });

  it('coach apaga a pausa (libera) e o aluno volta a ler e gravar', async () => {
    await comPausa();
    await assertSucceeds(deleteDoc(pausa('coach')));
    await assertSucceeds(getDoc(doc(db('ana'), 'mesos', 'm_ana')));
    await assertSucceeds(updateDoc(reg('ana', 'm_ana_s01_t1'), { 'cargas.sup.s2': 50, atualizadoEm: serverTimestamp() }));
  });

  it('coach sem 2º fator não apaga a pausa', async () => {
    await comPausa();
    await assertFails(deleteDoc(doc(contexto('coach', SEM_FATOR).firestore() as unknown as Firestore, 'pausasParq', 'ana')));
  });

  it('coach libera em lote: anamnese ganha liberadoEm e a pausa some', async () => {
    await comPausa();
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'anamneses', 'g1'), { ...anamnese('ana', { coracao: true }), em: Timestamp.now(), atualizadoEm: Timestamp.now() }),
    );
    const f = db('coach');
    const b = writeBatch(f);
    b.update(doc(f, 'anamneses', 'g1'), { liberadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() });
    b.delete(doc(f, 'pausasParq', 'ana'));
    await assertSucceeds(b.commit());
    await assertSucceeds(getDoc(doc(db('ana'), 'mesos', 'm_ana')));
  });

  it('coach lança anamnese grave pelo aluno e cria a pausa dele', async () => {
    const f = db('coach');
    const b = writeBatch(f);
    b.set(doc(f, 'anamneses', 'c1'), { ...anamnese('ana', { dorPeito: true }), origem: 'coach' });
    b.set(doc(f, 'pausasParq', 'ana'), { alunoId: 'ana' });
    await assertSucceeds(b.commit());
    await assertFails(getDoc(doc(db('ana'), 'mesos', 'm_ana')));
  });

  it('coach transfere a pausa do presencial para o uid novo (darAcessoAoApp): cria a nova e apaga a antiga', async () => {
    await comPausa('ana');
    const f = db('coach');
    const b = writeBatch(f);
    b.set(doc(f, 'pausasParq', 'bia'), { alunoId: 'bia' });
    b.delete(doc(f, 'pausasParq', 'ana'));
    await assertSucceeds(b.commit());
    await assertFails(getDoc(doc(db('bia'), 'mesos', 'm_bia')));
    await assertSucceeds(getDoc(doc(db('ana'), 'mesos', 'm_ana')));
    // Aluno não faz o mesmo: não apaga a pausa e não cria a de outro.
    await assertFails(deleteDoc(pausa('bia', 'bia')));
    await assertFails(setDoc(pausa('ana', 'bia'), { alunoId: 'bia' }));
  });

  it('id a_* só no próprio uid (a_{uid}); outro a_ é negado', async () => {
    await assertFails(setDoc(aniv('ana', 'a_bia'), anamnese('ana')));
    await assertFails(setDoc(aniv('ana', 'a_'), anamnese('ana')));
    await assertSucceeds(setDoc(aniv('ana', 'a_ana'), anamnese('ana')));
  });
});

// Exercícios cadastrados pelo coach (catálogo, #259): exerciciosProprios/{id}. Só o coach com 2º fator; sem renomear.
describe('exerciciosProprios', () => {
  const ex = (uid: string | undefined, id = 'p-supino-inclinado-articulada') => doc(db(uid), 'exerciciosProprios', id);
  const ok = (extra: object = {}) => ({
    base: 'Supino Inclinado', grupo: 'Peitorais', equipamento: 'maquina_articulada', sufixo: true, lateralidade: 'bilateral',
    modo: [], carga: 'por_lado', por: 'Gislane', em: serverTimestamp(), ...extra,
  });

  it('coach com 2º fator cria, lê, lista e apaga; não edita', async () => {
    await assertSucceeds(setDoc(ex('coach'), ok()));
    await assertSucceeds(getDoc(ex('coach')));
    await assertSucceeds(getDocs(collection(db('coach'), 'exerciciosProprios')));
    await assertFails(setDoc(ex('coach'), ok({ base: 'Supino Reto' })));
    await assertSucceeds(deleteDoc(ex('coach')));
  });

  it('coach corrige só equipamento, lateralidade e carga; com sufixo o equipamento não troca', async () => {
    await assertSucceeds(setDoc(ex('coach'), ok({ sufixo: false })));
    await assertSucceeds(updateDoc(ex('coach'), { equipamento: 'maquina_seletora', lateralidade: 'unilateral', carga: 'total', em: serverTimestamp() }));
    await assertFails(updateDoc(ex('coach'), { base: 'Outro Nome', em: serverTimestamp() }));
    await assertFails(updateDoc(ex('coach'), { grupo: 'Dorsais', em: serverTimestamp() }));
    await assertFails(updateDoc(ex('coach'), { sufixo: true, em: serverTimestamp() }));
    await assertFails(updateDoc(ex('coach'), { equipamento: 'maquina', em: serverTimestamp() }));
    await assertFails(updateDoc(ex('coach'), { carga: 'kg', em: serverTimestamp() }));
    await assertFails(updateDoc(ex('ana'), { carga: 'total', em: serverTimestamp() }));
    await assertSucceeds(setDoc(ex('coach', 'p-com-sufixo'), ok()));
    await assertSucceeds(updateDoc(ex('coach', 'p-com-sufixo'), { carga: 'total', em: serverTimestamp() }));
    await assertFails(updateDoc(ex('coach', 'p-com-sufixo'), { equipamento: 'barra', em: serverTimestamp() }));
  });

  it('coach cadastra isométrico ou excêntrico, um modo só (#257)', async () => {
    await assertSucceeds(setDoc(ex('coach', 'p-prancha-alta-suspensao'), ok({ modo: ['isometrico'] })));
    await assertSucceeds(setDoc(ex('coach', 'p-remada-lenta-polia'), ok({ modo: ['excentrico'] })));
    await assertFails(updateDoc(ex('coach', 'p-prancha-alta-suspensao'), { modo: [], em: serverTimestamp() }));
  });

  it('coach: nega id, equipamento, lados, modo, carga e campos inválidos', async () => {
    await assertFails(setDoc(ex('coach', 'supino'), ok()));
    await assertFails(setDoc(ex('coach'), ok({ equipamento: 'maquina' })));
    await assertFails(setDoc(ex('coach'), ok({ lateralidade: 'dois' })));
    await assertFails(setDoc(ex('coach'), ok({ modo: ['isometrico', 'excentrico'] })));
    await assertFails(setDoc(ex('coach'), ok({ modo: ['concentrico'] })));
    await assertFails(setDoc(ex('coach'), ok({ carga: 'kg' })));
    await assertFails(setDoc(ex('coach'), ok({ base: 'ab' })));
    await assertFails(setDoc(ex('coach'), ok({ base: 'x'.repeat(61) })));
    await assertFails(setDoc(ex('coach'), ok({ apelidos: [] })));
    await assertFails(setDoc(ex('coach'), ok({ em: passado })));
  });

  it('coach sem 2º fator, aluno e anônimo: nada', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'exerciciosProprios', 'p-supino-inclinado-articulada'), { ...ok(), em: Timestamp.now() }),
    );
    const semFator = doc(contexto('coach', SEM_FATOR).firestore() as unknown as Firestore, 'exerciciosProprios', 'p-supino-inclinado-articulada');
    await assertFails(getDoc(semFator));
    await assertFails(setDoc(doc(contexto('coach', SEM_FATOR).firestore() as unknown as Firestore, 'exerciciosProprios', 'p-outro'), ok()));
    for (const uid of ['ana', undefined]) {
      await assertFails(getDoc(ex(uid)));
      await assertFails(getDocs(collection(db(uid), 'exerciciosProprios')));
      await assertFails(setDoc(ex(uid, 'p-outro'), ok()));
      await assertFails(deleteDoc(ex(uid)));
    }
  });
});

// Correções do coach sobre o catálogo base: ajustesCatalogo/{exercicioId}. Qualquer logado lê; só o coach grava.
describe('ajustesCatalogo', () => {
  const aj = (uid: string | undefined, id = 'remada-baixa-barra-neutra') => doc(db(uid), 'ajustesCatalogo', id);
  const ok = (extra: object = {}) => ({ equipamento: 'maquina_seletora', mecanismo: 'pinos', carga: 'total', por: 'Gislane', em: serverTimestamp(), ...extra });

  it('coach grava, atualiza e apaga; aluno e coach leem', async () => {
    await assertSucceeds(setDoc(aj('coach'), ok()));
    await assertSucceeds(setDoc(aj('coach'), { lateralidade: 'unilateral', por: 'Gislane', em: serverTimestamp() }));
    await assertSucceeds(getDoc(aj('coach')));
    await assertSucceeds(getDoc(aj('ana')));
    await assertSucceeds(getDocs(collection(db('ana'), 'ajustesCatalogo')));
    await assertSucceeds(deleteDoc(aj('coach')));
  });

  it('aluno não grava nem apaga; anônimo e sem login não leem', async () => {
    await assertSucceeds(setDoc(aj('coach'), ok()));
    await assertFails(setDoc(aj('ana', 'outro-id'), ok()));
    await assertFails(setDoc(aj('ana'), ok({ carga: 'por_lado' })));
    await assertFails(deleteDoc(aj('ana')));
    await assertFails(getDoc(aj(undefined)));
  });

  it('coach sem 2º fator não grava', async () => {
    const semFator = doc(contexto('coach', SEM_FATOR).firestore() as unknown as Firestore, 'ajustesCatalogo', 'remada-baixa-barra-neutra');
    await assertFails(setDoc(semFator, ok()));
  });

  it('coach: campo extra, enum inválido, sem por/em ou em antigo são recusados', async () => {
    await assertFails(setDoc(aj('coach'), ok({ nome: 'Outro' })));
    await assertFails(setDoc(aj('coach'), ok({ equipamento: 'maquina' })));
    await assertFails(setDoc(aj('coach'), ok({ mecanismo: 'magico' })));
    await assertFails(setDoc(aj('coach'), ok({ lateralidade: 'dois' })));
    await assertFails(setDoc(aj('coach'), ok({ carga: 'kg' })));
    await assertFails(setDoc(aj('coach'), { carga: 'total', em: serverTimestamp() }));
    await assertFails(setDoc(aj('coach'), ok({ em: passado })));
    await assertFails(setDoc(aj('coach', 'Id Inválido'), ok()));
  });
});

// Máquinas do coach (catálogo, #260): maquinas/{id}. Só o coach com 2º fator; edita mantendo o id.
describe('maquinas', () => {
  const REF_A = 'mq-aaaaaaaaaaaaaaaaaaa1';
  const REF_B = 'mq-bbbbbbbbbbbbbbbbbbb2';
  const maq = (uid: string | undefined, id = 'm-academia-cadeira-extensora') => doc(db(uid), 'maquinas', id);
  const nivel = (extra: object = {}) => ({
    nome: 'Cadeira Extensora', local: 'Academia', tipo: 'maquina', unidade: 'nivel', niveis: 12, kgNivel: [5, 10, 15],
    porLado: false, exercicios: ['cadeira-extensora-tradicional'], ref: REF_A, por: 'Gislane', em: serverTimestamp(), ...extra,
  });
  const kg = (extra: object = {}) => ({
    nome: 'Crossover', local: 'Academia', tipo: 'duasPolias', unidade: 'kg', incremento: 5, maximo: 100, complementos: [0.625, 0.625],
    polia: '2:1', porLado: true, fabricante: 'Life Fitness', modelo: 'G7', obs: 'Torre da esquerda', exercicios: [], ref: REF_B, por: 'Gislane',
    em: serverTimestamp(), ...extra,
  });

  it('coach com 2º fator cria, lê, lista, edita e apaga', async () => {
    await assertSucceeds(setDoc(maq('coach'), nivel()));
    await assertSucceeds(setDoc(maq('coach', 'm-academia-crossover'), kg()));
    await assertSucceeds(getDoc(maq('coach')));
    await assertSucceeds(getDocs(collection(db('coach'), 'maquinas')));
    await assertSucceeds(setDoc(maq('coach'), nivel({ niveis: 15 })));
    // Troca de nível para kg: setDoc inteiro, sem sobrar campo do modo anterior.
    const { polia: _p, ...seletoraKg } = kg({ nome: 'Cadeira Extensora', tipo: 'maquina', ref: REF_A }) as Record<string, unknown>;
    await assertSucceeds(setDoc(maq('coach'), seletoraKg));
    await assertSucceeds(deleteDoc(maq('coach')));
  });

  it('coach: nega id, tipo, unidade misturada, polia fora de polia, limites e campos extras', async () => {
    await assertFails(setDoc(maq('coach', 'extensora'), nivel()));
    await assertFails(setDoc(maq('coach'), nivel({ tipo: 'halter' })));
    await assertFails(setDoc(maq('coach'), nivel({ unidade: 'libras' })));
    await assertFails(setDoc(maq('coach'), nivel({ incremento: 5 })));
    await assertFails(setDoc(maq('coach'), nivel({ niveis: 0 })));
    await assertFails(setDoc(maq('coach'), nivel({ niveis: 41 })));
    await assertFails(setDoc(maq('coach'), nivel({ niveis: 2.5 })));
    await assertFails(setDoc(maq('coach'), nivel({ niveis: 2 }))); // kgNivel com 3 itens
    await assertFails(setDoc(maq('coach'), nivel({ polia: '2:1' })));
    await assertFails(setDoc(maq('coach'), kg({ polia: '3:1' })));
    await assertFails(setDoc(maq('coach'), kg({ incremento: 0 })));
    await assertFails(setDoc(maq('coach'), kg({ maximo: 501 })));
    await assertFails(setDoc(maq('coach'), kg({ niveis: 10 })));
    await assertFails(setDoc(maq('coach'), kg({ complementos: [1, 1, 1, 1, 1] })));
    await assertFails(setDoc(maq('coach'), kg({ fabricante: '' })));
    await assertFails(setDoc(maq('coach'), nivel({ nome: 'x' })));
    await assertFails(setDoc(maq('coach'), nivel({ local: 'x'.repeat(61) })));
    await assertFails(setDoc(maq('coach'), nivel({ porLado: 'sim' })));
    await assertFails(setDoc(maq('coach'), nivel({ exercicios: Array.from({ length: 41 }, (_, i) => `e${i}`) })));
    await assertFails(setDoc(maq('coach'), nivel({ alunoId: 'ana' })));
    await assertFails(setDoc(maq('coach'), nivel({ em: passado })));
    await assertFails(setDoc(maq('coach'), nivel({ rotuloAluno: '' })));
    await assertFails(setDoc(maq('coach'), nivel({ rotuloAluno: 'x'.repeat(41) })));
    await assertSucceeds(setDoc(maq('coach'), nivel({ rotuloAluno: 'Extensora 2' })));
  });

  it('ref opaca: obrigatória ao criar, com formato, e não muda ao editar', async () => {
    const { ref: _r, ...semRef } = nivel() as Record<string, unknown>;
    await assertFails(setDoc(maq('coach', 'm-nova'), semRef));
    await assertFails(setDoc(maq('coach', 'm-nova'), nivel({ ref: 'mq-curta' })));
    await assertFails(setDoc(maq('coach', 'm-nova'), nivel({ ref: 'm-academia-cadeira-extensora' })));
    await assertSucceeds(setDoc(maq('coach', 'm-nova'), nivel()));
    await assertFails(setDoc(maq('coach', 'm-nova'), nivel({ ref: REF_B })));
    await assertFails(updateDoc(maq('coach', 'm-nova'), { ref: REF_B, em: serverTimestamp() }));
    await assertFails(updateDoc(maq('coach', 'm-nova'), { ref: deleteField(), em: serverTimestamp() }));
    await assertSucceeds(setDoc(maq('coach', 'm-nova'), nivel({ niveis: 15 })));
  });

  it('cadastro antigo sem ref ganha uma (uma vez)', async () => {
    const { ref: _r, ...antigo } = nivel() as Record<string, unknown>;
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'maquinas', 'm-academia-antiga'), { ...antigo, em: Timestamp.now() }),
    );
    await assertFails(updateDoc(maq('coach', 'm-academia-antiga'), { niveis: 13, em: serverTimestamp() })); // edição sem ref
    await assertSucceeds(updateDoc(maq('coach', 'm-academia-antiga'), { ref: REF_A, em: serverTimestamp() }));
    await assertFails(updateDoc(maq('coach', 'm-academia-antiga'), { ref: REF_B, em: serverTimestamp() }));
  });

  it('academiaId: id a-… válido; outro formato, vazio ou número é recusado', async () => {
    await assertSucceeds(setDoc(maq('coach'), nivel({ academiaId: 'a-centro' })));
    await assertSucceeds(updateDoc(maq('coach'), { academiaId: 'a-outra', em: serverTimestamp() }));
    await assertFails(setDoc(maq('coach'), nivel({ academiaId: 'centro' })));
    await assertFails(setDoc(maq('coach'), nivel({ academiaId: '' })));
    await assertFails(setDoc(maq('coach'), nivel({ academiaId: 'a-' })));
    await assertFails(setDoc(maq('coach'), nivel({ academiaId: 5 })));
  });

  it('coach sem 2º fator, aluno e anônimo: nada', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'maquinas', 'm-academia-cadeira-extensora'), { ...nivel(), em: Timestamp.now() }),
    );
    const semFator = contexto('coach', SEM_FATOR).firestore() as unknown as Firestore;
    await assertFails(getDoc(doc(semFator, 'maquinas', 'm-academia-cadeira-extensora')));
    await assertFails(setDoc(doc(semFator, 'maquinas', 'm-outra'), nivel()));
    for (const uid of ['ana', undefined]) {
      await assertFails(getDoc(maq(uid)));
      await assertFails(getDocs(collection(db(uid), 'maquinas')));
      await assertFails(setDoc(maq(uid, 'm-outra'), nivel()));
      await assertFails(setDoc(maq(uid), nivel({ niveis: 3 })));
      await assertFails(deleteDoc(maq(uid)));
    }
  });
});

// Academias do coach (academias/{id}) e o vínculo do aluno (usuarios.academiaId).
describe('academias', () => {
  const acad = (uid: string | undefined, id = 'a-centro') => doc(db(uid), 'academias', id);
  const dados = (extra: object = {}) => ({ nome: 'Academia Centro', em: serverTimestamp(), ...extra });

  it('coach cria, lê, lista, edita e apaga', async () => {
    await assertSucceeds(setDoc(acad('coach'), dados({ obs: 'Rua A, 10' })));
    await assertSucceeds(getDoc(acad('coach')));
    await assertSucceeds(getDocs(collection(db('coach'), 'academias')));
    await assertSucceeds(setDoc(acad('coach'), dados({ nome: 'Centro' })));
    await assertSucceeds(deleteDoc(acad('coach')));
  });

  it('coach: nega id, nome, obs, campo extra e hora', async () => {
    await assertFails(setDoc(acad('coach', 'centro'), dados()));
    await assertFails(setDoc(acad('coach'), dados({ nome: '' })));
    await assertFails(setDoc(acad('coach'), dados({ nome: 'x'.repeat(61) })));
    await assertFails(setDoc(acad('coach'), dados({ obs: '' })));
    await assertFails(setDoc(acad('coach'), dados({ obs: 'x'.repeat(141) })));
    await assertFails(setDoc(acad('coach'), dados({ alunoId: 'ana' })));
    await assertFails(setDoc(acad('coach'), dados({ em: passado })));
  });

  it('aluno, coach sem 2º fator e anônimo: nada', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'academias', 'a-centro'), { nome: 'Centro', em: Timestamp.now() }),
    );
    const semFator = contexto('coach', SEM_FATOR).firestore() as unknown as Firestore;
    await assertFails(getDoc(doc(semFator, 'academias', 'a-centro')));
    await assertFails(setDoc(doc(semFator, 'academias', 'a-outra'), dados()));
    for (const uid of ['ana', undefined]) {
      await assertFails(getDoc(acad(uid)));
      await assertFails(getDocs(collection(db(uid), 'academias')));
      await assertFails(setDoc(acad(uid, 'a-outra'), dados()));
      await assertFails(setDoc(acad(uid), dados({ nome: 'X' })));
      await assertFails(deleteDoc(acad(uid)));
    }
  });

  it('academiaId no perfil: só o coach grava (id válido); o aluno não altera nem apaga', async () => {
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { academiaId: 'a-centro' }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { nome: 'Ana', academiaId: 'a-centro' }));
    const ana = doc(db('coach'), 'usuarios', 'ana');
    await assertSucceeds(updateDoc(ana, { academiaId: 'a-centro' }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { academiaId: 'a-outra' }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { academiaId: deleteField() }));
    await assertSucceeds(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { nome: 'Ana Maria' })); // o resto continua igual
    await assertFails(updateDoc(ana, { academiaId: 'centro' }));
    await assertFails(updateDoc(ana, { academiaId: 5 }));
    await assertSucceeds(updateDoc(ana, { academiaId: deleteField() }));
  });

  it('#530: filial e arquivada na academia (tipos conferidos)', async () => {
    await assertSucceeds(setDoc(acad('coach'), dados({ filial: 'Bairro', arquivada: true })));
    await assertFails(setDoc(acad('coach'), dados({ filial: '' })));
    await assertFails(setDoc(acad('coach'), dados({ filial: 'x'.repeat(41) })));
    await assertFails(setDoc(acad('coach'), dados({ arquivada: 'sim' })));
  });

  it('#530: academiaIds no perfil: só o coach; lista de ids válidos, pode ficar vazia', async () => {
    const meu = doc(db('ana'), 'usuarios', 'ana');
    const ana = doc(db('coach'), 'usuarios', 'ana');
    await assertFails(updateDoc(meu, { academiaIds: ['a-centro'] }));
    await assertFails(updateDoc(meu, { academiaIds: arrayUnion('a-centro') }));
    await assertSucceeds(updateDoc(ana, { academiaIds: arrayUnion('a-centro', 'a-bairro') }));
    await assertFails(updateDoc(meu, { academiaIds: deleteField() }));
    await assertSucceeds(updateDoc(meu, { nome: 'Ana Maria' }));
    for (const ruim of ['a-centro', [''], ['centro'], [5], ['a-ok', 'x'], Array.from({ length: 21 }, (_, i) => `a-${i}`)]) {
      await assertFails(updateDoc(ana, { academiaIds: ruim }));
    }
    await assertSucceeds(updateDoc(ana, { academiaIds: arrayRemove('a-centro', 'a-bairro') })); // fica vazia
  });
});

// Demo grátis (fase 1b): config/demo, cadastro 'demo', liberado() do lead e o meso demo.
describe('demo grátis', () => {
  const abrirPromo = (dados: object = { aberta: true }) =>
    env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, 'config', 'demo'), dados));
  const semanas = (n: number) => Timestamp.fromMillis(Date.now() + n * DIA);

  describe('config/demo', () => {
    const cfg = (uid?: string) => doc(db(uid), 'config', 'demo');

    it('só o coach (com 2º fator) grava; qualquer logado lê; anônimo não', async () => {
      await assertSucceeds(setDoc(cfg('coach'), { aberta: true, ate: futuro, whatsapp: '5511999999999' }));
      for (const uid of ['ana', 'agu', 'lead', 'leadv', 'blq']) await assertSucceeds(getDoc(cfg(uid)));
      await assertFails(getDoc(cfg()));
      for (const uid of ['ana', 'lead', 'agu']) await assertFails(setDoc(cfg(uid), { aberta: true }));
      await assertFails(setDoc(doc(contexto('coach', SEM_FATOR).firestore() as unknown as Firestore, 'config', 'demo'), { aberta: true }));
    });

    it('nega campo extra, tipos errados, whatsapp inválido e outro id', async () => {
      await assertFails(setDoc(cfg('coach'), {}));
      await assertFails(setDoc(cfg('coach'), { aberta: 'sim' }));
      await assertFails(setDoc(cfg('coach'), { aberta: true, extra: 1 }));
      await assertFails(setDoc(cfg('coach'), { aberta: true, ate: '2026-12-31' }));
      await assertFails(setDoc(cfg('coach'), { aberta: true, whatsapp: '+55 11 99999-9999' }));
      await assertFails(setDoc(cfg('coach'), { aberta: true, whatsapp: '123' }));
      await assertFails(setDoc(doc(db('coach'), 'config', 'outro'), { aberta: true }));
      await assertSucceeds(setDoc(cfg('coach'), { aberta: false }));
      await assertSucceeds(deleteDoc(cfg('coach')));
    });
  });

  describe('cadastro com promo', () => {
    const novo = (extra: object = {}) => ({ papel: 'aluno', status: 'demo', nome: 'Novo', email: 'n@x.com', criadoEm: serverTimestamp(), demoAte: semanas(30), ...extra });
    const criar = (dados: object, id = 'novo') => setDoc(doc(dbEmail('novo', 'n@x.com'), 'usuarios', id), dados);

    it('promo aberta: nasce demo com demoAte em 30 dias (e até 31, folga do relógio)', async () => {
      await abrirPromo();
      await assertSucceeds(criar(novo()));
    });
    it('promo aberta com `ate` no futuro: vale', async () => {
      await abrirPromo({ aberta: true, ate: futuro });
      await assertSucceeds(criar(novo()));
    });
    it('promo fechada, com `ate` vencido ou sem config: nega demo', async () => {
      await assertFails(criar(novo())); // sem config/demo
      await abrirPromo({ aberta: false });
      await assertFails(criar(novo()));
      await abrirPromo({ aberta: true, ate: passado });
      await assertFails(criar(novo()));
    });
    it('promo fechada: o cadastro aguardando segue igual', async () => {
      await abrirPromo({ aberta: false });
      await assertSucceeds(criar({ papel: 'aluno', status: 'aguardando', nome: 'Novo', email: 'n@x.com', criadoEm: serverTimestamp() }));
    });
    it('nega demoAte além de 31 dias, no passado, agora, texto ou ausente', async () => {
      await abrirPromo();
      await assertFails(criar(novo({ demoAte: semanas(32) })));
      await assertFails(criar(novo({ demoAte: semanas(365) })));
      await assertFails(criar(novo({ demoAte: passado })));
      await assertFails(criar(novo({ demoAte: Timestamp.now() })));
      await assertFails(criar(novo({ demoAte: '2027-01-01' })));
      const { demoAte: _d, ...sem } = novo();
      await assertFails(criar(sem));
    });
    it('demoAte só com status demo; nega ativo/aguardando com demoAte e pagoAte junto', async () => {
      await abrirPromo();
      await assertFails(criar(novo({ status: 'aguardando' })));
      await assertFails(criar(novo({ status: 'ativo' })));
      await assertFails(criar(novo({ pagoAte: futuro })));
      await assertFails(criar(novo({ papel: 'coach' })));
      await assertFails(criar(novo({ email: 'outro@x.com' })));
    });
    it('não regrava perfil existente para virar demo, nem o lead muda o próprio status/demoAte', async () => {
      await abrirPromo();
      await assertFails(setDoc(doc(dbEmail('agu', 'g@x.com'), 'usuarios', 'agu'), { papel: 'aluno', status: 'demo', nome: 'Agu', email: 'g@x.com', demoAte: semanas(30) }));
      await assertFails(updateDoc(doc(db('lead'), 'usuarios', 'lead'), { demoAte: semanas(300) }));
      await assertFails(updateDoc(doc(db('lead'), 'usuarios', 'lead'), { status: 'ativo', pagoAte: futuro }));
      await assertFails(updateDoc(doc(db('leadv'), 'usuarios', 'leadv'), { demoAte: futuro }));
    });
  });

  describe('liberado() do lead', () => {
    beforeEach(() =>
      env.withSecurityRulesDisabled(async (ctx) => {
        const admin = ctx.firestore() as unknown as Firestore;
        for (const a of ['lead', 'leadv']) {
          await setDoc(doc(admin, 'mesos', `m_${a}`), { alunoId: a, nome: 'Meso 1', semanas: 8, frequencia: 3 });
          await setDoc(doc(admin, 'registros', `m_${a}_s01_t1`), registro(a));
        }
      }),
    );

    it('no prazo: lê o próprio meso e registro e grava registro novo', async () => {
      await assertSucceeds(getDoc(doc(db('lead'), 'mesos', 'm_lead')));
      await assertSucceeds(getDoc(reg('lead', 'm_lead_s01_t1')));
      await assertSucceeds(setDoc(reg('lead', 'm_lead_s01_t2'), { ...registro('lead', 1, 2), atualizadoEm: serverTimestamp() }));
      await assertSucceeds(updateDoc(reg('lead', 'm_lead_s01_t1'), { 'cargas.sup.s2': 45, atualizadoEm: serverTimestamp() }));
    });
    it('demo vencida (sem carência): nada, mesmo vencida há só 1 minuto; o ativo vencido há 3 dias ainda lê', async () => {
      await assertFails(getDoc(doc(db('leadv'), 'mesos', 'm_leadv')));
      await assertFails(getDoc(reg('leadv', 'm_leadv_s01_t1')));
      await assertFails(updateDoc(reg('leadv', 'm_leadv_s01_t1'), { 'cargas.sup.s2': 45, atualizadoEm: serverTimestamp() }));
      await assertFails(setDoc(reg('leadv', 'm_leadv_s01_t2'), { ...registro('leadv', 1, 2), atualizadoEm: serverTimestamp() }));
      await assertSucceeds(getDoc(doc(db('car'), 'mesos', 'm_car')));
    });
    it('lead não lê meso de outro nem lista tudo; ainda lê o próprio perfil vencido', async () => {
      await assertFails(getDoc(doc(db('lead'), 'mesos', 'm_ana')));
      await assertFails(getDocs(collection(db('lead'), 'mesos')));
      await assertSucceeds(getDoc(doc(db('leadv'), 'usuarios', 'leadv')));
    });
    it('demoAte sozinho não libera outro status (bloqueado com demoAte)', async () => {
      await env.withSecurityRulesDisabled((ctx) =>
        setDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'blq'), { papel: 'aluno', nome: 'Blq', email: 'l@x.com', status: 'bloqueado', demoAte: futuro }),
      );
      await assertFails(getDoc(doc(db('blq'), 'mesos', 'm_blq')));
    });
    it('anamnese: o lead no prazo cria a própria; vencido não; liberadoEm só o coach', async () => {
      const r = { coracao: true, dorPeito: false, tontura: false, doencaCronica: false, remedio: false, ossoArticulacao: false, supervisaoMedica: false, declaracao: true };
      const nova = (aluno: string) => ({ alunoId: aluno, versao: 2, origem: 'aluno', r, em: serverTimestamp(), atualizadoEm: serverTimestamp() });
      // "Sim" grave exige a pausa no mesmo lote (pausasParq); sem ela, negado.
      await assertFails(setDoc(doc(db('lead'), 'anamneses', 'a_lead'), nova('lead')));
      const fl = db('lead');
      const lote = writeBatch(fl);
      lote.set(doc(fl, 'anamneses', 'a_lead'), nova('lead'));
      lote.set(doc(fl, 'pausasParq', 'lead'), { alunoId: 'lead' });
      await assertSucceeds(lote.commit());
      await assertFails(setDoc(doc(db('leadv'), 'anamneses', 'a_leadv'), nova('leadv')));
      await assertFails(updateDoc(doc(db('lead'), 'anamneses', 'a_lead'), { liberadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() }));
      await assertSucceeds(updateDoc(doc(db('coach'), 'anamneses', 'a_lead'), { liberadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() }));
    });
    it('virar aluno (coach): status ativo + pagoAte e o acesso passa a valer pelo pagamento', async () => {
      await assertSucceeds(updateDoc(doc(db('coach'), 'usuarios', 'leadv'), { status: 'ativo', pagoAte: futuro }));
      await assertSucceeds(getDoc(doc(db('leadv'), 'mesos', 'm_leadv')));
    });
  });

  describe('meso demo do lead', () => {
    const doc_ = (uid: string, extra: object = {}, entrada: Parameters<typeof gerarTreinoDemo>[0] = { frequencia: 3, nivel: 'iniciante', tempoMin: 60, inicio: '2026-12-01' }) => ({
      nome: 'Treino demo',
      ...mesoParaDoc(gerarTreinoDemo(entrada)),
      alunoId: uid,
      origem: 'demo',
      criadoEm: serverTimestamp(),
      atualizadoEm: serverTimestamp(),
      ...extra,
    });
    const meso = (uid: string, id = `demo-${uid}`) => doc(db(uid), 'mesos', id);
    // Anamnese do lead no id fixo a_{uid}: a regra do meso demo lê este caminho (PAR-Q todo "não" ou liberadoEm do coach).
    const NAO = { coracao: false, dorPeito: false, tontura: false, doencaCronica: false, remedio: false, ossoArticulacao: false, supervisaoMedica: false, declaracao: true };
    const anam = (aluno: string, r: object = NAO, extra: object = {}) => ({ alunoId: aluno, versao: 2, origem: 'aluno', r, em: serverTimestamp(), atualizadoEm: serverTimestamp(), ...extra });
    const semear = (id: string, dados: object) =>
      env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, 'anamneses', id), dados));
    beforeEach(() => semear('a_lead', anam('lead')));

    it('o lead cria um, do gerador, e lê de volta (todas as frequências e níveis)', async () => {
      await assertSucceeds(setDoc(meso('lead'), doc_('lead')));
      await assertSucceeds(getDoc(meso('lead')));
      await assertSucceeds(getDocs(query(collection(db('lead'), 'mesos'), where('alunoId', '==', 'lead'))));
      for (const frequencia of [2, 4, 5] as const)
        for (const nivel of ['avancado', 'intermediario'] as const) {
          await env.clearFirestore();
          await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'lead'), usuarios.lead));
          await semear('a_lead', anam('lead'));
          await assertSucceeds(setDoc(meso('lead'), doc_('lead', {}, { frequencia, nivel, tempoMin: 90, inicio: '2026-12-01', dias: undefined })));
        }
    });

    it('só 1: segundo envio (atualizar/regravar) e outro id são negados; sem editar nem apagar', async () => {
      await assertSucceeds(setDoc(meso('lead'), doc_('lead')));
      await assertFails(setDoc(meso('lead'), doc_('lead', { nome: 'Outro' }))); // regravar = update
      await assertFails(updateDoc(meso('lead'), { semanas: 5, atualizadoEm: serverTimestamp() }));
      await assertFails(updateDoc(meso('lead'), { origem: 'coach' }));
      await assertFails(deleteDoc(meso('lead')));
      await assertFails(setDoc(meso('lead', 'demo-2'), doc_('lead')));
      await assertFails(setDoc(meso('lead', 'm_lead_extra'), doc_('lead')));
      await assertFails(setDoc(doc(db('lead'), 'mesos', 'demo-ana'), doc_('ana'))); // id de outro
      await assertFails(setDoc(doc(db('lead'), 'mesos', 'demo-ana'), doc_('lead'))); // id de outro, dono próprio
    });

    it('só com status demo e no prazo: ativo, aguardando, bloqueado e demo vencida negam', async () => {
      for (const uid of ['ana', 'agu', 'blq', 'leadv', 'exp']) await assertFails(setDoc(meso(uid), doc_(uid)));
    });

    it('nega dono, origem ou campos fora do molde', async () => {
      await assertFails(setDoc(meso('lead'), doc_('lead', { alunoId: 'ana' })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { origem: 'coach' })));
      const { origem: _o, ...semOrigem } = doc_('lead');
      await assertFails(setDoc(meso('lead'), semOrigem));
      await assertFails(setDoc(meso('lead'), doc_('lead', { extra: 1 })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { adaptadoEm: serverTimestamp() })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { criadoEm: passado })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { atualizadoEm: futuro })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { nome: '' })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { nome: 'x'.repeat(61) })));
    });

    it('nega tamanho e conteúdo fora do limite: semanas, frequência, treinos longos, métodos, trocas, progressão', async () => {
      const base = doc_('lead') as Record<string, unknown> & { divisao: Record<string, unknown[]>; progressao: Record<string, Record<string, unknown>> };
      const t1 = base.divisao.t1;
      await assertFails(setDoc(meso('lead'), doc_('lead', { semanas: 12 })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { frequencia: 6 })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { frequencia: 4 }))); // diverge do tamanho da divisão (3)
      await assertFails(setDoc(meso('lead'), doc_('lead', { divisao: { ...base.divisao, t1: Array(13).fill(t1[0]) } })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { divisao: { ...base.divisao, t9: t1 } })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { metodos: [{ id: 'm' }] })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { trocas: { '1-1-1': { slotId: 'x', nome: 'Y' } } })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { adicoes: { '1-1': [t1[0]] } })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { progressao: { ...base.progressao, principais: { w1: [1], w2: [1], w3: [1], w4: [1], w5: [1], w6: [1] } } })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { semanas: 4 }))); // a demo tem 5 semanas
      await assertFails(setDoc(meso('lead'), doc_('lead', { inicio: '2026-00-01' }))); // mês que não existe
      await assertFails(setDoc(meso('lead'), doc_('lead', { inicio: '2026-13-01' })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { progressao: { ...base.progressao, auxiliares: { w1: [1, 1, 1, 1, 1, 1, 1] } } }))); // semana com mais de 6 séries
      await assertFails(setDoc(meso('lead'), doc_('lead', { progressao: { ...base.progressao, auxiliares: { w1: 5 } } }))); // semana não é lista
      await assertFails(setDoc(meso('lead'), doc_('lead', { progressao: { ...base.progressao, padrao: { x: [1] } } }))); // chave fora de w1..w5
      await assertFails(setDoc(meso('lead'), doc_('lead', { progressaoExercicio: { x: null } }))); // meso demo não leva progressão por exercício
      await assertFails(setDoc(meso('lead'), doc_('lead', { progressaoExercicio: { s1: { w1: [10] } } })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { tempoLimiteMin: 600 })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { pausaS: 100000 })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { inicio: 'hoje' })));
      await assertFails(setDoc(meso('lead'), doc_('lead', { dias: [1, 2, 3, 4, 5, 6] })));
    });

    describe('trava do PAR-Q na regra', () => {
      const SIM = { ...NAO, remedio: true };
      const lead2 = () => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'lead2'), { papel: 'aluno', nome: 'Lead2', email: 'l2@x.com', status: 'demo', demoAte: futuro }));
      const liberarCoach = () => updateDoc(doc(db('coach'), 'anamneses', 'a_lead'), { liberadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() });

      it('sem anamnese: nega', async () => {
        await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore() as unknown as Firestore, 'anamneses', 'a_lead')));
        await assertFails(setDoc(meso('lead'), doc_('lead')));
      });
      it('sete "não": permite', async () => {
        await assertSucceeds(setDoc(meso('lead'), doc_('lead')));
      });
      it.each(['coracao', 'dorPeito', 'tontura', 'doencaCronica', 'remedio', 'ossoArticulacao', 'supervisaoMedica'])('"sim" em %s sem liberação: nega', async (k) => {
        await semear('a_lead', anam('lead', { ...NAO, [k]: true }));
        await assertFails(setDoc(meso('lead'), doc_('lead')));
      });
      it('coach lança a primeira anamnese pelo lead (id fixo a_{uid}, tudo "não"): permite', async () => {
        await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore() as unknown as Firestore, 'anamneses', 'a_lead')));
        await assertSucceeds(setDoc(doc(db('coach'), 'anamneses', 'a_lead'), { ...anam('lead'), origem: 'coach', vistaEm: serverTimestamp() }));
        await assertSucceeds(setDoc(meso('lead'), doc_('lead')));
      });
      it('"sim" com liberadoEm gravado pelo coach: permite', async () => {
        await semear('a_lead', anam('lead', SIM));
        await assertFails(setDoc(meso('lead'), doc_('lead')));
        await assertSucceeds(liberarCoach());
        await assertSucceeds(setDoc(meso('lead'), doc_('lead')));
      });
      it('anamnese de outra conta não serve (nem a de outro dono no id do lead, nem a de outro lead, nem id automático)', async () => {
        await lead2();
        await semear('a_lead', anam('lead2')); // id do lead, mas dona é outra conta
        await assertFails(setDoc(meso('lead'), doc_('lead')));
        await semear('a_lead2', anam('lead2')); // a do outro lead não serve para o lead
        await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore() as unknown as Firestore, 'anamneses', 'a_lead')));
        await assertFails(setDoc(meso('lead'), doc_('lead')));
        await semear('qualquer', anam('lead')); // dele, mas fora do id fixo
        await assertFails(setDoc(meso('lead'), doc_('lead')));
        await assertSucceeds(setDoc(doc(db('lead2'), 'mesos', 'demo-lead2'), doc_('lead2'))); // cada um com a sua
      });
      it('o lead não troca "sim" por "não": nada de regravar, apagar nem criar outra versão', async () => {
        await assertSucceeds(env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore() as unknown as Firestore, 'anamneses', 'a_lead'))));
        await assertSucceeds(setDoc(doc(db('lead'), 'anamneses', 'a_lead'), anam('lead', SIM)));
        await assertFails(setDoc(doc(db('lead'), 'anamneses', 'a_lead'), anam('lead', NAO))); // regravar = update
        await assertFails(updateDoc(doc(db('lead'), 'anamneses', 'a_lead'), { r: NAO, atualizadoEm: serverTimestamp() }));
        await assertFails(deleteDoc(doc(db('lead'), 'anamneses', 'a_lead')));
        await assertFails(setDoc(doc(db('lead'), 'anamneses', 'a_lead_2'), anam('lead', NAO))); // outro id fixo
        await assertFails(setDoc(doc(collection(db('lead'), 'anamneses')), anam('lead', NAO))); // id automático
        await assertFails(setDoc(meso('lead'), doc_('lead')));
      });
      it('o lead não grava liberadoEm (nem na criação, nem depois, nem em outra anamnese)', async () => {
        await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore() as unknown as Firestore, 'anamneses', 'a_lead')));
        await assertFails(setDoc(doc(db('lead'), 'anamneses', 'a_lead'), anam('lead', SIM, { liberadoEm: serverTimestamp() })));
        await assertSucceeds(setDoc(doc(db('lead'), 'anamneses', 'a_lead'), anam('lead', SIM)));
        await assertFails(updateDoc(doc(db('lead'), 'anamneses', 'a_lead'), { liberadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() }));
        await assertFails(setDoc(meso('lead'), doc_('lead')));
      });
      it('aluno pago (ativo) continua enviando versões novas com id automático', async () => {
        await assertSucceeds(setDoc(doc(collection(db('ana'), 'anamneses')), anam('ana', SIM)));
        await assertSucceeds(setDoc(doc(collection(db('ana'), 'anamneses')), anam('ana', NAO)));
      });
    });

    describe('prazo da demo (demoAte relativo ao request.time)', () => {
      const ajustar = (ms: number) =>
        env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'lead'), { demoAte: Timestamp.fromMillis(Date.now() + ms) }));
      const HORA = 3600_000;
      it('dia 29 (falta 1 dia) e dia 30 (faltam poucas horas): ainda cria meso e lê', async () => {
        await ajustar(25 * HORA);
        await assertSucceeds(setDoc(meso('lead'), doc_('lead')));
        await assertSucceeds(getDoc(meso('lead')));
        await ajustar(HORA);
        await assertSucceeds(getDoc(meso('lead')));
      });
      it('dia 30 libera criar o meso', async () => {
        await ajustar(HORA);
        await assertSucceeds(setDoc(meso('lead'), doc_('lead')));
      });
      it('depois do demoAte: nega criar e ler (sem carência)', async () => {
        await assertSucceeds(setDoc(meso('lead'), doc_('lead')));
        await ajustar(-60_000);
        await assertFails(getDoc(meso('lead')));
        await assertFails(getDocs(query(collection(db('lead'), 'mesos'), where('alunoId', '==', 'lead'))));
        await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore() as unknown as Firestore, 'mesos', 'demo-lead')));
        await assertFails(setDoc(meso('lead'), doc_('lead')));
      });
    });

    it('aluno comum e anônimo continuam sem criar meso; o coach continua podendo tudo', async () => {
      await assertFails(setDoc(meso('ana', 'm_novo'), { alunoId: 'ana', nome: 'Meu' }));
      await assertFails(setDoc(doc(db(), 'mesos', 'demo-ana'), doc_('ana')));
      await assertSucceeds(setDoc(doc(db('coach'), 'mesos', 'demo-lead'), doc_('lead')));
      await assertSucceeds(updateDoc(doc(db('coach'), 'mesos', 'demo-lead'), { semanas: 8 }));
    });
  });
});

// Planos (fase 2): planos/{id}. Só o coach cria e altera; ninguém apaga; o aluno lê só o plano do próprio perfil.
describe('planos', () => {
  const plano = (extra: object = {}) => ({ nome: 'Plano 2x', valor: 400, aulasSemana: 2, remarcacoesSemana: 1, ativo: true, criadoEm: serverTimestamp(), ...extra });
  const ref = (uid: string | undefined, id = 'p1') => doc(db(uid), 'planos', id);
  // Dados sem o campo do servidor, para o update (criadoEm precisa continuar igual ao que está salvo).
  const semCriado = ({ criadoEm: _c, ...r }: Record<string, unknown>) => r;

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const admin = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(admin, 'planos', 'p1'), { ...plano(), criadoEm: Timestamp.fromMillis(1000) });
      await setDoc(doc(admin, 'planos', 'p2'), { ...plano({ nome: 'Plano 3x' }), criadoEm: Timestamp.fromMillis(1000) });
      await setDoc(doc(admin, 'usuarios', 'ana'), { ...usuarios.ana, planoId: 'p1' });
    });
  });

  it('coach cria, lê, lista, edita e desativa', async () => {
    await assertSucceeds(setDoc(ref('coach', 'p9'), plano()));
    await assertSucceeds(getDoc(ref('coach', 'p9')));
    await assertSucceeds(getDocs(collection(db('coach'), 'planos')));
    await assertSucceeds(updateDoc(ref('coach'), { nome: 'Plano 2x Premium', valor: 450.5, aulasSemana: 3, remarcacoesSemana: 2 }));
    await assertSucceeds(updateDoc(ref('coach'), { ativo: false }));
    await assertSucceeds(updateDoc(ref('coach'), { ativo: true }));
  });

  it('coach não apaga', async () => {
    await assertFails(deleteDoc(ref('coach')));
  });

  it('valor é opcional: plano novo sem valor passa, antigo com valor continua e valor inválido recusa', async () => {
    const { valor: _v, ...semValor } = plano();
    await assertSucceeds(setDoc(ref('coach', 'pv1'), semValor));
    await assertSucceeds(setDoc(ref('coach', 'pv2'), plano()));
    await assertFails(setDoc(ref('coach', 'pv3'), plano({ valor: 0 })));
    await assertSucceeds(updateDoc(ref('coach'), { aulasSemana: 3 })); // p1 antigo com valor
  });

  it('reposicoesMes: 0 a 8 em mensal e pacote; fora disso, online e híbrida recusam', async () => {
    for (const reposicoesMes of [0, 3, 8]) await assertSucceeds(setDoc(ref('coach', `pr${reposicoesMes}`), plano({ reposicoesMes })));
    for (const reposicoesMes of [-1, 9, 1.5, '2']) await assertFails(setDoc(ref('coach', 'p8'), plano({ reposicoesMes })));
    await assertSucceeds(setDoc(ref('coach', 'p7'), plano({ tipo: 'pacote', aulasPacote: 10, reposicoesMes: 2 })));
    const { aulasSemana: _a, remarcacoesSemana: _r, ...semAulas } = plano();
    await assertFails(setDoc(ref('coach', 'p6'), { ...semAulas, tipo: 'online', reposicoesMes: 1 }));
    await assertFails(setDoc(ref('coach', 'p6'), { ...semAulas, tipo: 'hibrida', avaliacoesMes: 1, reposicoesMes: 1 }));
    await assertSucceeds(updateDoc(ref('coach'), { reposicoesMes: 2 }));
  });

  it('coach: nega campo extra, tipos errados e valores fora do limite', async () => {
    await assertFails(setDoc(ref('coach', 'p9'), plano({ extra: 1 })));
    await assertFails(setDoc(ref('coach', 'p9'), plano({ nome: '' })));
    await assertFails(setDoc(ref('coach', 'p9'), plano({ nome: 'a'.repeat(41) })));
    await assertSucceeds(setDoc(ref('coach', 'p9'), plano({ nome: 'a'.repeat(40) })));
    for (const valor of [0, -1, 100000.01, '400']) await assertFails(setDoc(ref('coach', 'p8'), plano({ valor })));
    for (const aulasSemana of [0, 8, 1.5, '2']) await assertFails(setDoc(ref('coach', 'p8'), plano({ aulasSemana })));
    for (const remarcacoesSemana of [-1, 3, 0.5]) await assertFails(setDoc(ref('coach', 'p8'), plano({ remarcacoesSemana })));
    await assertFails(setDoc(ref('coach', 'p8'), plano({ ativo: 'sim' })));
    await assertFails(setDoc(ref('coach', 'p8'), plano({ criadoEm: Timestamp.fromMillis(5) }))); // não é a hora do servidor
    const { ativo: _a, ...semAtivo } = plano();
    await assertFails(setDoc(ref('coach', 'p8'), semAtivo));
    await assertFails(updateDoc(ref('coach'), { extra: 1 }));
    await assertFails(updateDoc(ref('coach'), { valor: 0 }));
    await assertFails(updateDoc(ref('coach'), { aulasSemana: 9 }));
    await assertFails(updateDoc(ref('coach'), { criadoEm: serverTimestamp() })); // criadoEm não muda
  });

  it('coach sem 2º fator não grava nem lê', async () => {
    const c = contexto('coach', SEM_FATOR).firestore() as unknown as Firestore;
    await assertFails(setDoc(doc(c, 'planos', 'p9'), plano()));
    await assertFails(getDoc(doc(c, 'planos', 'p1')));
  });

  it('aluno não cria nem edita plano', async () => {
    await assertFails(setDoc(ref('ana', 'p9'), plano()));
    await assertFails(updateDoc(ref('ana'), { valor: 1 }));
    await assertFails(setDoc(ref('ana'), semCriado(plano())));
    await assertFails(deleteDoc(ref('ana')));
    await assertFails(setDoc(ref(undefined, 'p9'), plano()));
  });

  it('aluno lê só o plano do próprio perfil', async () => {
    await assertSucceeds(getDoc(ref('ana', 'p1')));
    await assertFails(getDoc(ref('ana', 'p2')));
    await assertFails(getDoc(ref('bia', 'p1'))); // bia não tem planoId
    await assertFails(getDocs(collection(db('ana'), 'planos'))); // lista é do coach
    await assertFails(getDoc(ref(undefined, 'p1')));
  });

  it('aluno não grava planoId no próprio perfil', async () => {
    await assertFails(updateDoc(doc(db('bia'), 'usuarios', 'bia'), { planoId: 'p2' }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { planoId: deleteField() }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { nome: 'Ana', planoId: 'p2' }));
    await assertSucceeds(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { nome: 'Ana Maria' })); // o resto continua igual
  });

  it('coach grava planoId válido (com a mensalidade) e recusa inválido', async () => {
    const bia = doc(db('coach'), 'usuarios', 'bia');
    await assertSucceeds(updateDoc(bia, { planoId: 'p2', mensalidade: 400 }));
    await assertSucceeds(getDoc(ref('bia', 'p2'))); // agora o aluno lê o plano dele
    await assertSucceeds(updateDoc(bia, { planoId: 'a'.repeat(64) }));
    await assertFails(updateDoc(bia, { planoId: '' }));
    await assertFails(updateDoc(bia, { planoId: 'a'.repeat(65) }));
    await assertFails(updateDoc(bia, { planoId: 5 }));
    await assertSucceeds(updateDoc(bia, { planoId: deleteField() })); // tirar o plano
  });

  it('tipos de plano (fase 5a): campos por tipo e plano antigo sem tipo', async () => {
    const { aulasSemana: _a, remarcacoesSemana: _r, ...base } = plano();
    // mensal explícito, pacote, online e híbrida válidos
    await assertSucceeds(setDoc(ref('coach', 't1'), plano({ tipo: 'mensal', avaliacoesMes: 1 })));
    await assertSucceeds(setDoc(ref('coach', 't2'), plano({ tipo: 'pacote', aulasPacote: 10, avaliacoesMes: 0 })));
    await assertSucceeds(setDoc(ref('coach', 't3'), { ...base, tipo: 'online' }));
    await assertSucceeds(setDoc(ref('coach', 't4'), { ...base, tipo: 'hibrida', avaliacoesMes: 1 }));
    // plano antigo (sem tipo) continua válido e editável
    await assertSucceeds(updateDoc(ref('coach', 'p1'), { valor: 410 }));
    // pacote: aulasPacote 1..200 inteiro e obrigatório
    for (const aulasPacote of [0, 201, 1.5, '10']) await assertFails(setDoc(ref('coach', 't5'), plano({ tipo: 'pacote', aulasPacote })));
    await assertSucceeds(setDoc(ref('coach', 't5'), plano({ tipo: 'pacote', aulasPacote: 200 })));
    await assertFails(setDoc(ref('coach', 't6'), plano({ tipo: 'pacote' }))); // sem aulasPacote
    await assertFails(setDoc(ref('coach', 't6'), plano({ tipo: 'mensal', aulasPacote: 10 }))); // aulasPacote só no pacote
    // pacote e mensal exigem aulas e remarcações
    await assertFails(setDoc(ref('coach', 't6'), { ...base, tipo: 'pacote', aulasPacote: 10 }));
    await assertFails(setDoc(ref('coach', 't6'), { ...base, tipo: 'mensal' }));
    // consultoria sem aulas nem remarcações
    await assertFails(setDoc(ref('coach', 't6'), plano({ tipo: 'online' })));
    await assertFails(setDoc(ref('coach', 't6'), plano({ tipo: 'hibrida', avaliacoesMes: 1 })));
    await assertFails(setDoc(ref('coach', 't6'), { ...base, tipo: 'online', aulasPacote: 5 }));
    // avaliacoesMes: 0..4 inteiro; proibido no online; obrigatório na híbrida
    for (const avaliacoesMes of [-1, 5, 1.5, '1']) await assertFails(setDoc(ref('coach', 't6'), plano({ avaliacoesMes })));
    await assertSucceeds(setDoc(ref('coach', 't6'), plano({ avaliacoesMes: 4 })));
    await assertFails(setDoc(ref('coach', 't7'), { ...base, tipo: 'online', avaliacoesMes: 0 }));
    await assertFails(setDoc(ref('coach', 't7'), { ...base, tipo: 'hibrida' }));
    // tipo desconhecido
    for (const tipo of ['semanal', 5, '']) await assertFails(setDoc(ref('coach', 't7'), plano({ tipo })));
  });

  it('trocar o tipo na edição exige o documento final válido', async () => {
    await assertSucceeds(updateDoc(ref('coach'), { tipo: 'pacote', aulasPacote: 12 }));
    await assertFails(updateDoc(ref('coach', 'p2'), { tipo: 'online' })); // sobraram aulasSemana e remarcacoesSemana
    await assertSucceeds(updateDoc(ref('coach', 'p2'), { tipo: 'online', aulasSemana: deleteField(), remarcacoesSemana: deleteField() }));
  });

  it('nascimento e alturaCm no perfil: só o coach grava, com formato e faixa', async () => {
    const bia = doc(db('coach'), 'usuarios', 'bia');
    await assertSucceeds(updateDoc(bia, { nascimento: '1990-06-15', alturaCm: 168 }));
    for (const v of ['15/06/1990', '1990-13-01', '1990-02-32', '1890-01-01', 19900615, null]) await assertFails(updateDoc(bia, { nascimento: v }));
    for (const v of [99, 251, '170', null]) await assertFails(updateDoc(bia, { alturaCm: v }));
    // aluno não grava nenhum dos dois
    const eu = doc(db('bia'), 'usuarios', 'bia');
    await assertFails(updateDoc(eu, { nascimento: '1991-01-02' }));
    await assertFails(updateDoc(eu, { alturaCm: 169 }));
  });

  it('pacoteDesde e pacoteFeitas: só o coach grava, com tipo e faixa', async () => {
    const bia = doc(db('coach'), 'usuarios', 'bia');
    await assertSucceeds(updateDoc(bia, { planoId: 'p2', mensalidade: 400, pacoteDesde: Timestamp.now(), pacoteFeitas: 0 }));
    await assertSucceeds(updateDoc(bia, { pacoteDesde: serverTimestamp(), pacoteFeitas: 200 }));
    for (const v of ['2026-12-02', 20261202, null]) await assertFails(updateDoc(bia, { pacoteDesde: v }));
    for (const v of [-1, 201, 1.5, '3', null]) await assertFails(updateDoc(bia, { pacoteFeitas: v }));
    await assertSucceeds(updateDoc(bia, { planoId: deleteField(), pacoteDesde: deleteField(), pacoteFeitas: deleteField() }));
    // aluno não grava nenhum dos dois
    const eu = doc(db('bia'), 'usuarios', 'bia');
    await assertFails(updateDoc(eu, { pacoteDesde: Timestamp.now() }));
    await assertFails(updateDoc(eu, { pacoteFeitas: 0 }));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'ana'), { ...usuarios.ana, planoId: 'p1', pacoteDesde: Timestamp.now(), pacoteFeitas: 3 });
    });
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { pacoteDesde: deleteField() }));
    await assertFails(updateDoc(doc(db('ana'), 'usuarios', 'ana'), { pacoteFeitas: 0 }));
    await assertSucceeds(getDoc(doc(db('ana'), 'usuarios', 'ana'))); // o aluno lê o próprio
  });

  it('trocar os fixos de um pacote: agenda e perfil no mesmo lote do coach', async () => {
    const c = db('coach');
    const lote = writeBatch(c);
    lote.set(doc(c, 'agenda', 'ana'), { fixos: [{ dia: 1, hora: '18:00' }], atualizadoEm: serverTimestamp() });
    lote.update(doc(c, 'usuarios', 'ana'), { pacoteFeitas: 2, pacoteDesde: Timestamp.now() });
    await assertSucceeds(lote.commit());
  });

  it('coach atualiza plano e mensalidades dos alunos num lote só', async () => {
    const c = db('coach');
    const lote = writeBatch(c);
    lote.update(doc(c, 'planos', 'p1'), { valor: 500 });
    lote.update(doc(c, 'usuarios', 'ana'), { mensalidade: 500 });
    await assertSucceeds(lote.commit());
  });
});

// Agenda (fase 3): config/horarios, agenda/{alunoId} e remarcacoes/{uid}_{semana}_{n}. Horário de São Paulo (UTC−03:00).
describe('agenda', () => {
  const H = 3600_000;
  const plano = (extra: object = {}) => ({ nome: 'Plano', valor: 400, aulasSemana: 2, remarcacoesSemana: 1, ativo: true, criadoEm: Timestamp.fromMillis(1000), ...extra });
  const pad = (n: number) => String(n).padStart(2, '0');
  // Segunda-feira (SP) da semana do instante: texto e início (ms).
  const segundaSP = (ms: number) => {
    const l = new Date(ms - 3 * H);
    const ini = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - ((l.getUTCDay() + 6) % 7) * DIA;
    return { texto: new Date(ini).toISOString().slice(0, 10), inicio: ini + 3 * H };
  };
  // { dia (0 = domingo), hora } de SP: o mesmo formato do app.
  const horario = (ms: number) => {
    const l = new Date(ms - 3 * H);
    return { dia: l.getUTCDay(), hora: `${pad(l.getUTCHours())}:${pad(l.getUTCMinutes())}` };
  };
  const minuto = (ms: number) => Math.floor(ms / 60000) * 60000;
  // Terça 18:00 e quinta 19:00 de uma semana futura (a segunda depois da próxima: sempre > 24 h à frente).
  const base = segundaSP(Date.now() + 8 * DIA);
  const DE = base.inicio + DIA + 18 * H;
  const PARA = base.inicio + 3 * DIA + 19 * H;

  const rem = (extra: object = {}, de = DE, para = PARA) => ({
    alunoId: 'ana',
    deEm: Timestamp.fromMillis(de),
    paraEm: Timestamp.fromMillis(para),
    semana: segundaSP(de).texto,
    criadaEm: serverTimestamp(),
    ...extra,
  });
  const idRem = (uid = 'ana', de = DE, n = 1) => `${uid}_${segundaSP(de).texto}_${n}`;
  const ref = (uid: string | undefined, id: string) => doc(db(uid), 'remarcacoes', id);

  // Prepara plano, perfis, horários livres (os de PARA) e fixos (os de DE) de ana.
  const preparar = async (de = DE, para = PARA) => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const admin = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(admin, 'planos', 'p1'), plano());
      await setDoc(doc(admin, 'planos', 'p2'), plano({ remarcacoesSemana: 2 }));
      await setDoc(doc(admin, 'planos', 'p3'), plano({ ativo: false }));
      await setDoc(doc(admin, 'usuarios', 'ana'), { ...usuarios.ana, planoId: 'p1' });
      await setDoc(doc(admin, 'usuarios', 'bia'), { ...usuarios.bia, planoId: 'p3' });
      await setDoc(doc(admin, 'usuarios', 'exp'), { ...usuarios.exp, planoId: 'p1' });
      await setDoc(doc(admin, 'config', 'horarios'), { livres: [horario(para), { dia: 1, hora: '07:00' }], duracaoMin: 60 });
      for (const u of ['ana', 'bia', 'exp']) await setDoc(doc(admin, 'agenda', u), { fixos: [horario(de)], atualizadoEm: Timestamp.fromMillis(1000) });
    });
  };
  beforeEach(() => preparar());

  describe('config/horarios', () => {
    const horarios = (extra: object = {}) => ({ livres: [{ dia: 2, hora: '18:00' }], duracaoMin: 60, ...extra });
    it('coach grava; logado lê; aluno não grava; anônimo não lê', async () => {
      await assertSucceeds(setDoc(doc(db('coach'), 'config', 'horarios'), horarios()));
      await assertSucceeds(getDoc(doc(db('ana'), 'config', 'horarios')));
      await assertFails(setDoc(doc(db('ana'), 'config', 'horarios'), horarios()));
      await assertFails(getDoc(doc(db(), 'config', 'horarios')));
    });
    it('coach: campos fechados e limites', async () => {
      const r = doc(db('coach'), 'config', 'horarios');
      await assertFails(setDoc(r, horarios({ extra: 1 })));
      await assertFails(setDoc(r, { livres: [] }));
      await assertFails(setDoc(r, horarios({ duracaoMin: 29 })));
      await assertFails(setDoc(r, horarios({ duracaoMin: 181 })));
      await assertFails(setDoc(r, horarios({ duracaoMin: 45.5 })));
      await assertSucceeds(setDoc(r, horarios({ duracaoMin: 180 })));
      await assertSucceeds(setDoc(r, horarios({ livres: Array.from({ length: 504 }, (_, i) => ({ dia: i % 7, hora: '08:00' })) })));
      await assertFails(setDoc(r, horarios({ livres: Array.from({ length: 505 }, (_, i) => ({ dia: i % 7, hora: '08:00' })) })));
      await assertFails(setDoc(r, horarios({ livres: 'x' })));
    });
    describe('config/ocupacao', () => {
      const base = Date.now();
      const ts = (h: number) => Timestamp.fromMillis(base + h * H);
      const mapa = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(base + (i + 1) * H), 1]));
      const doc600 = (n: number) => ({ ocupados: mapa(n), ate: ts(1000), atualizadoEm: serverTimestamp() });
      const k = (h: number) => new FieldPath('ocupados', String(base + h * H));
      const semear = (ocupados: object = mapa(3)) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, 'config', 'ocupacao'), { ocupados, ate: ts(1000), atualizadoEm: Timestamp.now() }));
      it('coach grava o doc inteiro; qualquer logado lê', async () => {
        await assertSucceeds(setDoc(doc(db('coach'), 'config', 'ocupacao'), doc600(3)));
        await assertSucceeds(getDoc(doc(db('ana'), 'config', 'ocupacao')));
        await assertSucceeds(getDoc(doc(db('exp'), 'config', 'ocupacao')));
        await assertFails(getDoc(doc(db(), 'config', 'ocupacao')));
      });
      it('limite de 600 chaves e chaves fixas', async () => {
        const r = doc(db('coach'), 'config', 'ocupacao');
        await assertSucceeds(setDoc(r, doc600(600)));
        await assertFails(setDoc(r, doc600(601)));
        await assertFails(setDoc(r, { ...doc600(1), ocupados: [ts(1)] }));
        await assertFails(setDoc(r, { ...doc600(1), extra: 1 }));
        await assertFails(setDoc(r, { ...doc600(1), atualizadoEm: Timestamp.fromMillis(1000) }));
      });
      it('aluno liberado mexe em até 2 chaves; não cria, não mexe em 3, não mexe em ate', async () => {
        await assertFails(setDoc(doc(db('ana'), 'config', 'ocupacao'), doc600(1)));
        await semear();
        const r = doc(db('ana'), 'config', 'ocupacao');
        await assertSucceeds(updateDoc(r, k(1), increment(1))); // 1 chave
        await assertSucceeds(updateDoc(r, k(9), increment(1))); // chave nova
        await assertSucceeds(updateDoc(r, k(2), increment(-1), k(3), increment(1))); // 2 chaves
        await assertFails(updateDoc(r, k(1), increment(1), k(2), increment(1), k(3), increment(1))); // 3 chaves
        await assertFails(updateDoc(r, k(1), increment(1), 'ate', ts(2000)));
      });
      it('aluno com pagamento vencido não mexe', async () => {
        await semear();
        await assertFails(updateDoc(doc(db('exp'), 'config', 'ocupacao'), k(1), increment(1)));
      });
      it('aluno não passa de 600', async () => {
        await semear(mapa(600));
        await assertFails(updateDoc(doc(db('ana'), 'config', 'ocupacao'), k(700), increment(1)));
      });
    });
    it('config com outro id continua fechada', async () => {
      await assertFails(setDoc(doc(db('coach'), 'config', 'outro'), horarios()));
      await assertFails(getDoc(doc(db('ana'), 'config', 'outro')));
    });
  });

  describe('agenda/{alunoId}', () => {
    const fixos = (extra: object = {}) => ({ fixos: [{ dia: 2, hora: '18:00' }], atualizadoEm: serverTimestamp(), ...extra });
    it('coach grava e lê todas; aluno não grava', async () => {
      await assertSucceeds(setDoc(doc(db('coach'), 'agenda', 'bia'), fixos()));
      await assertSucceeds(getDocs(collection(db('coach'), 'agenda')));
      await assertFails(setDoc(doc(db('ana'), 'agenda', 'ana'), fixos()));
      await assertFails(updateDoc(doc(db('ana'), 'agenda', 'ana'), { fixos: [] }));
    });
    it('aluno lê só a própria', async () => {
      await assertSucceeds(getDoc(doc(db('ana'), 'agenda', 'ana')));
      await assertFails(getDoc(doc(db('ana'), 'agenda', 'bia')));
      await assertFails(getDocs(collection(db('ana'), 'agenda')));
    });
    it('coach: campos fechados, até 7 horários e hora do servidor', async () => {
      const r = doc(db('coach'), 'agenda', 'bia');
      const sete = Array.from({ length: 7 }, (_, i) => ({ dia: i, hora: '08:00' }));
      await assertSucceeds(setDoc(r, fixos({ fixos: sete })));
      await assertFails(setDoc(r, fixos({ fixos: [...sete, { dia: 1, hora: '09:00' }] })));
      await assertFails(setDoc(r, fixos({ extra: 1 })));
      await assertFails(setDoc(r, fixos({ atualizadoEm: Timestamp.fromMillis(5) })));
      await assertFails(setDoc(r, { fixos: [] }));
    });
    it('coach: juntos opcional, lista de até 7', async () => {
      const r = doc(db('coach'), 'agenda', 'bia');
      const sete = Array.from({ length: 7 }, (_, i) => ({ dia: i, hora: '08:00' }));
      await assertSucceeds(setDoc(r, fixos({ juntos: [{ dia: 2, hora: '18:00' }] })));
      await assertSucceeds(setDoc(r, fixos({ juntos: [] })));
      await assertFails(setDoc(r, fixos({ juntos: [...sete, { dia: 1, hora: '09:00' }] })));
      await assertFails(setDoc(r, fixos({ juntos: 'sim' })));
      await assertFails(setDoc(r, fixos({ outra: [] })));
    });
  });

  describe('remarcação (criar)', () => {
    it('válida passa', async () => {
      await assertSucceeds(setDoc(ref('ana', idRem()), rem()));
    });
    it('domingo e 23:30 passam (limites de dia e de hora em SP)', async () => {
      const dom = base.inicio + 6 * DIA + 23 * H + 30 * 60000; // domingo 23:30, último horário da semana
      const ter = base.inicio + DIA + 23 * H + 30 * 60000;
      await preparar(ter, dom);
      await assertSucceeds(setDoc(ref('ana', idRem('ana', ter)), rem({}, ter, dom)));
    });
    it('segunda 00:00 (início da semana) passa e a segunda seguinte 00:00 não', async () => {
      const ini = base.inicio;
      const ter = base.inicio + DIA + 18 * H;
      await preparar(ter, ini);
      await assertSucceeds(setDoc(ref('ana', idRem('ana', ter)), rem({}, ter, ini)));
      const fim = base.inicio + 7 * DIA;
      await preparar(ter, fim);
      await assertFails(setDoc(ref('ana', idRem('ana', ter)), rem({}, ter, fim)));
    });
    it('recusa com menos de 24 h e aceita com 24 h cheias', async () => {
      const agora = minuto(Date.now());
      const de23 = agora + 23 * H;
      const para = agora + 23 * H + 60000;
      await preparar(de23, para);
      await assertFails(setDoc(ref('ana', idRem('ana', de23)), rem({}, de23, para)));
      // paraEm < 24 h, deEm longe
      const longe = agora + 3 * DIA;
      await preparar(longe, agora + 10 * H);
      await assertFails(setDoc(ref('ana', idRem('ana', longe)), rem({}, longe, agora + 10 * H)));
      // 25 h: as duas pontas passam. Se a virada de semana de SP cair logo depois de de25, a nova aula fica 30 min antes.
      const de25 = agora + 25 * H;
      const para25 = segundaSP(de25).texto === segundaSP(de25 + H).texto ? de25 + H : de25 - 30 * 60000;
      await preparar(de25, para25);
      await assertSucceeds(setDoc(ref('ana', idRem('ana', de25)), rem({}, de25, para25)));
    });
    it('recusa paraEm fora da semana e semana errada', async () => {
      await assertFails(setDoc(ref('ana', idRem()), rem({ paraEm: Timestamp.fromMillis(PARA + 7 * DIA) })));
      await assertFails(setDoc(ref('ana', idRem()), rem({ paraEm: Timestamp.fromMillis(PARA - 7 * DIA) })));
      const outra = segundaSP(DE + 7 * DIA).texto;
      await assertFails(setDoc(ref('ana', `ana_${outra}_1`), rem({ semana: outra })));
      // semana que não é segunda-feira (terça da mesma semana)
      const terca = new Date(base.inicio + DIA).toISOString().slice(0, 10);
      await assertFails(setDoc(ref('ana', `ana_${terca}_1`), rem({ semana: terca })));
      await assertFails(setDoc(ref('ana', idRem()), rem({ semana: 'x' })));
    });
    it('recusa horário fora de livres e deEm fora dos fixos', async () => {
      await assertFails(setDoc(ref('ana', idRem()), rem({ paraEm: Timestamp.fromMillis(PARA + H) }))); // 20:00 não é livre
      await assertFails(setDoc(ref('ana', idRem()), rem({ paraEm: Timestamp.fromMillis(PARA + 30000) }))); // segundos
      await assertFails(setDoc(ref('ana', idRem()), rem({ deEm: Timestamp.fromMillis(DE + H) }))); // 19:00 não é fixo
    });
    it('n respeita o limite do plano', async () => {
      await assertFails(setDoc(ref('ana', idRem('ana', DE, 2)), rem())); // plano p1: 1 por semana
      await assertFails(setDoc(ref('ana', idRem('ana', DE, 0)), rem()));
      await assertFails(setDoc(ref('ana', `ana_${base.texto}_x`), rem()));
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'ana'), { ...usuarios.ana, planoId: 'p2' });
      });
      await assertSucceeds(setDoc(ref('ana', idRem('ana', DE, 2)), rem()));
      await assertFails(setDoc(ref('ana', idRem('ana', DE, 3)), rem()));
    });
    it('consultoria não remarca; plano sem tipo e pacote remarcam', async () => {
      const gravar = (id: string, p: object) => env.withSecurityRulesDisabled(async (ctx) => {
        const admin = ctx.firestore() as unknown as Firestore;
        await setDoc(doc(admin, 'planos', id), p);
        await setDoc(doc(admin, 'usuarios', 'ana'), { ...usuarios.ana, planoId: id });
      });
      const { aulasSemana: _a, remarcacoesSemana: _r, ...semAulas } = plano();
      await gravar('on', { ...semAulas, tipo: 'online' });
      await assertFails(setDoc(ref('ana', idRem('ana', DE, 1)), rem()));
      await gravar('hi', { ...semAulas, tipo: 'hibrida', avaliacoesMes: 1 });
      await assertFails(setDoc(ref('ana', idRem('ana', DE, 1)), rem()));
      await gravar('pa', plano({ tipo: 'pacote', aulasPacote: 10 }));
      await assertSucceeds(setDoc(ref('ana', idRem('ana', DE, 1)), rem()));
      await env.withSecurityRulesDisabled(async (ctx) => { await deleteDoc(doc(ctx.firestore() as unknown as Firestore, 'remarcacoes', idRem('ana', DE, 1))); });
      await gravar('me', plano({ tipo: 'mensal' }));
      await assertSucceeds(setDoc(ref('ana', idRem('ana', DE, 1)), rem()));
    });
    it('id tem que ser o do próprio aluno e da semana', async () => {
      await assertFails(setDoc(ref('ana', 'qualquer'), rem()));
      await assertFails(setDoc(ref('ana', idRem('bia')), rem()));
    });
    it('sem plano, plano desativado e aluno não liberado são recusados', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'car'), usuarios.car);
        await setDoc(doc(ctx.firestore() as unknown as Firestore, 'agenda', 'car'), { fixos: [horario(DE)], atualizadoEm: Timestamp.fromMillis(1000) });
      });
      await assertFails(setDoc(ref('car', idRem('car')), rem({ alunoId: 'car' }))); // sem planoId
      await assertFails(setDoc(ref('bia', idRem('bia')), rem({ alunoId: 'bia' }))); // plano desativado
      await assertFails(setDoc(ref('exp', idRem('exp')), rem({ alunoId: 'exp' }))); // vencido além da tolerância
    });
    it('alunoId de outro e anônimo são recusados', async () => {
      await assertFails(setDoc(ref('ana', idRem()), rem({ alunoId: 'bia' })));
      await assertFails(setDoc(ref('bia', idRem('ana')), rem()));
      await assertFails(setDoc(ref(undefined, idRem()), rem()));
    });
    it('campos fechados e criadaEm do servidor', async () => {
      await assertFails(setDoc(ref('ana', idRem()), rem({ extra: 1 })));
      await assertFails(setDoc(ref('ana', idRem()), rem({ criadaEm: Timestamp.fromMillis(5) })));
      await assertFails(setDoc(ref('ana', idRem()), rem({ paraEm: Timestamp.fromMillis(DE) })));
    });
    it('coach não cria remarcação como aluno (sem plano) e aluno não altera', async () => {
      await assertFails(setDoc(ref('coach', idRem('coach')), rem({ alunoId: 'coach' })));
      await assertSucceeds(setDoc(ref('ana', idRem()), rem()));
      await assertFails(updateDoc(ref('ana', idRem()), { paraEm: Timestamp.fromMillis(PARA + DIA) }));
      await assertFails(updateDoc(ref('coach', idRem()), { paraEm: Timestamp.fromMillis(PARA + DIA) }));
    });
  });

  // Fase 7: o coach remarca qualquer aluno na faixa n 5..9, que não gasta a cota do aluno (1..remarcacoesSemana).
  describe('remarcação do coach', () => {
    it('coach cria para qualquer aluno, sem 24 h, sem livres e sem fixos', async () => {
      const agora = minuto(Date.now());
      const de = agora + 2 * H; // a menos de 24 h e fora dos fixos
      const para = segundaSP(de).texto === segundaSP(de + H + 15 * 60000).texto ? de + H + 15 * 60000 : de - 2 * H; // fora de livres
      await assertSucceeds(setDoc(ref('coach', idRem('ana', de, 5)), rem({}, de, para)));
      await assertSucceeds(setDoc(ref('coach', idRem('bia', DE, 9)), rem({ alunoId: 'bia' })));
    });
    it('n só de 5 a 9 e id do aluno e da semana', async () => {
      for (const n of [0, 1, 2, 4]) await assertFails(setDoc(ref('coach', idRem('ana', DE, n)), rem()));
      await assertFails(setDoc(ref('coach', `ana_${base.texto}_10`), rem()));
      await assertFails(setDoc(ref('coach', `ana_${base.texto}_x`), rem()));
      await assertFails(setDoc(ref('coach', idRem('bia', DE, 5)), rem())); // id de bia, doc de ana
      await assertFails(setDoc(ref('coach', 'qualquer'), rem()));
    });
    it('formato fechado: mesma semana, minuto cheio e criadaEm do servidor', async () => {
      await assertFails(setDoc(ref('coach', idRem('ana', DE, 5)), rem({ extra: 1 })));
      await assertFails(setDoc(ref('coach', idRem('ana', DE, 5)), rem({ criadaEm: Timestamp.fromMillis(5) })));
      await assertFails(setDoc(ref('coach', idRem('ana', DE, 5)), rem({ paraEm: Timestamp.fromMillis(PARA + 7 * DIA) })));
      await assertFails(setDoc(ref('coach', idRem('ana', DE, 5)), rem({ paraEm: Timestamp.fromMillis(PARA + 30000) })));
      await assertFails(setDoc(ref('coach', idRem('ana', DE, 5)), rem({ paraEm: Timestamp.fromMillis(DE) })));
      const { semana: _s, ...semSemana } = rem();
      await assertFails(setDoc(ref('coach', idRem('ana', DE, 5)), semSemana));
    });
    it('aluno não cria na faixa do coach; a do coach não gasta a cota dele', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'ana'), { ...usuarios.ana, planoId: 'p2' });
      });
      for (const n of [5, 9]) await assertFails(setDoc(ref('ana', idRem('ana', DE, n)), rem()));
      await assertFails(setDoc(ref('bia', idRem('ana', DE, 5)), rem()));
      await assertSucceeds(setDoc(ref('coach', idRem('ana', DE, 5)), rem()));
      await assertSucceeds(setDoc(ref('ana', idRem('ana', DE, 1)), rem()));
    });
    it('coach não altera; lote apaga a anterior e cria a nova', async () => {
      await assertSucceeds(setDoc(ref('ana', idRem()), rem()));
      const f = db('coach');
      const lote = writeBatch(f);
      lote.delete(doc(f, 'remarcacoes', idRem()));
      lote.set(doc(f, 'remarcacoes', idRem('ana', DE, 5)), rem({}, DE, PARA + H));
      await assertSucceeds(lote.commit());
      await assertFails(updateDoc(ref('coach', idRem('ana', DE, 5)), { paraEm: Timestamp.fromMillis(PARA) }));
    });
  });

  describe('remarcação (ler e cancelar)', () => {
    const semear = async (de: number, id: string) => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore() as unknown as Firestore, 'remarcacoes', id), {
          alunoId: 'ana', deEm: Timestamp.fromMillis(de), paraEm: Timestamp.fromMillis(de + H), semana: segundaSP(de).texto, criadaEm: Timestamp.fromMillis(1000),
        });
      });
    };
    it('aluno lê só as dele; coach lê todas', async () => {
      await semear(DE, idRem());
      await assertSucceeds(getDocs(query(collection(db('ana'), 'remarcacoes'), where('alunoId', '==', 'ana'))));
      await assertFails(getDocs(query(collection(db('bia'), 'remarcacoes'), where('alunoId', '==', 'ana'))));
      await assertFails(getDoc(ref('bia', idRem())));
      await assertSucceeds(getDoc(ref('ana', idRem())));
      await assertSucceeds(getDocs(collection(db('coach'), 'remarcacoes')));
    });
    it('aluno cancela com mais de 24 h e não com menos', async () => {
      await semear(DE, idRem());
      await assertSucceeds(deleteDoc(ref('ana', idRem())));
      const perto = minuto(Date.now()) + 23 * H;
      await semear(perto, idRem('ana', perto));
      await assertFails(deleteDoc(ref('ana', idRem('ana', perto))));
    });
    it('outro aluno não apaga; coach apaga qualquer uma', async () => {
      await semear(DE, idRem());
      await assertFails(deleteDoc(ref('bia', idRem())));
      const perto = minuto(Date.now()) + 2 * H;
      await semear(perto, idRem('ana', perto));
      await assertSucceeds(deleteDoc(ref('coach', idRem('ana', perto))));
      await assertSucceeds(deleteDoc(ref('coach', idRem())));
    });
    it('aluno não apaga a remarcação feita pelo coach (n 5..9)', async () => {
      await semear(DE, idRem('ana', DE, 5));
      await assertFails(deleteDoc(ref('ana', idRem('ana', DE, 5))));
      await assertSucceeds(deleteDoc(ref('coach', idRem('ana', DE, 5))));
    });
  });
  // Avaliações físicas agendadas (fase 5b): agendamentosAvaliacao/{alunoId}_{mes}_{n}.
  describe('agendamentosAvaliacao', () => {
    const mesDe = (ms: number) => new Date(ms - 3 * H).toISOString().slice(0, 7);
    // Quarta da semana de DE (ver acima): 07:00, livre no preparar abaixo.
    const EM = base.inicio + 2 * DIA + 7 * H;
    const mes = mesDe(EM);
    const ag = (extra: object = {}, em = EM) => ({ alunoId: 'ana', em: Timestamp.fromMillis(em), mes: mesDe(em), criadaEm: serverTimestamp(), ...extra });
    const idAg = (uid = 'ana', m = mes, n = 1) => `${uid}_${m}_${n}`;
    const refA = (uid: string | undefined, id: string) => doc(db(uid), 'agendamentosAvaliacao', id);
    const livre = async (em: number) => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore() as unknown as Firestore, 'config', 'horarios'), { livres: [horario(em), horario(PARA)], duracaoMin: 60 });
      });
    };
    const plano2 = async (id: string, p: object, uid = 'ana') => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        const admin = ctx.firestore() as unknown as Firestore;
        await setDoc(doc(admin, 'planos', id), p);
        await setDoc(doc(admin, 'usuarios', uid), { ...usuarios[uid as 'ana'], planoId: id });
      });
    };
    const { aulasSemana: _a, remarcacoesSemana: _r, ...semAulas } = plano();
    const hibrida = (n = 1, extra: object = {}) => ({ ...semAulas, tipo: 'hibrida', avaliacoesMes: n, ...extra });
    beforeEach(async () => { await livre(EM); await plano2('hi', hibrida()); });

    it('aluno com plano que inclui avaliação agenda em horário livre', async () => {
      await assertSucceeds(setDoc(refA('ana', idAg()), ag()));
    });
    it('personal com avaliacoesMes também agenda; sem avaliacoesMes (0) ou online não', async () => {
      await plano2('me', plano({ avaliacoesMes: 1 }));
      await assertSucceeds(setDoc(refA('ana', idAg()), ag()));
      await env.withSecurityRulesDisabled(async (ctx) => { await deleteDoc(doc(ctx.firestore() as unknown as Firestore, 'agendamentosAvaliacao', idAg())); });
      await plano2('me0', plano());
      await assertFails(setDoc(refA('ana', idAg()), ag()));
      await plano2('on', { ...semAulas, tipo: 'online' });
      await assertFails(setDoc(refA('ana', idAg()), ag()));
    });
    it('o id limita por mês: n até avaliacoesMes', async () => {
      await assertFails(setDoc(refA('ana', idAg('ana', mes, 2)), ag()));
      await assertFails(setDoc(refA('ana', idAg('ana', mes, 0)), ag()));
      await plano2('hi2', hibrida(2));
      await assertSucceeds(setDoc(refA('ana', idAg('ana', mes, 2)), ag()));
      await assertFails(setDoc(refA('ana', idAg('ana', mes, 3)), ag()));
    });
    it('id e mes têm que bater com o aluno e o mês de SP de em', async () => {
      await assertFails(setDoc(refA('ana', 'qualquer'), ag()));
      await assertFails(setDoc(refA('ana', idAg('bia')), ag()));
      await assertFails(setDoc(refA('ana', idAg()), ag({ mes: '2020-01' })));
      await assertFails(setDoc(refA('ana', idAg()), ag({ alunoId: 'bia' })));
    });
    it('mês de SP, não de UTC: 22:00 do último dia do mês é o mesmo mês', async () => {
      // Último dia de um mês futuro, 22:00 SP (01:00 UTC do mês seguinte).
      const l = new Date(EM + 40 * DIA - 3 * H);
      const ultimo = Date.UTC(l.getUTCFullYear(), l.getUTCMonth() + 1, 1) - DIA + 22 * H + 3 * H;
      await livre(ultimo);
      const m = mesDe(ultimo);
      await assertSucceeds(setDoc(refA('ana', idAg('ana', m)), ag({}, ultimo)));
      await assertFails(setDoc(refA('ana', idAg('ana', new Date(ultimo).toISOString().slice(0, 7), 1)), ag({ mes: new Date(ultimo).toISOString().slice(0, 7) }, ultimo)));
    });
    it('exige horário livre, 24 h, minuto cheio e criadaEm do servidor', async () => {
      await assertFails(setDoc(refA('ana', idAg()), ag({}, EM + H))); // 08:00 não é livre
      const perto = minuto(Date.now()) + 2 * H;
      await livre(perto);
      await assertFails(setDoc(refA('ana', idAg('ana', mesDe(perto))), ag({}, perto))); // livre, mas a menos de 24 h
      await assertFails(setDoc(refA('ana', idAg()), ag({ em: Timestamp.fromMillis(EM + 30_000) })));
      await assertFails(setDoc(refA('ana', idAg()), ag({ criadaEm: Timestamp.fromMillis(5) })));
      await assertFails(setDoc(refA('ana', idAg()), ag({ extra: 1 })));
    });
    it('plano desativado, sem plano e aluno não liberado são recusados', async () => {
      await plano2('off', hibrida(1, { ativo: false }));
      await assertFails(setDoc(refA('ana', idAg()), ag()));
      await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore() as unknown as Firestore, 'usuarios', 'ana'), { ...usuarios.ana }); });
      await assertFails(setDoc(refA('ana', idAg()), ag()));
      await plano2('hi', hibrida(), 'exp');
      await assertFails(setDoc(refA('exp', idAg('exp')), ag({ alunoId: 'exp' })));
    });
    it('sem update fora da troca de horário do aluno', async () => {
      await assertSucceeds(setDoc(refA('ana', idAg()), ag()));
      await assertFails(updateDoc(refA('ana', idAg()), { em: Timestamp.fromMillis(EM + DIA) })); // não é livre
      await assertFails(updateDoc(refA('ana', idAg()), { alunoId: 'bia' }));
      await assertFails(updateDoc(refA('coach', idAg()), { em: Timestamp.fromMillis(EM + DIA) }));
    });
    // Fase 7: trocar o horário. Mesmo mês = update de `em`/`criadaEm`; outro mês = lote apagar + criar.
    describe('trocar horário', () => {
      const NOVO = EM + H; // quarta 08:00: mesmo dia, mesmo mês
      const livres = async (...l: number[]) => {
        await env.withSecurityRulesDisabled(async (ctx) => {
          await setDoc(doc(ctx.firestore() as unknown as Firestore, 'config', 'horarios'), { livres: l.map(horario), duracaoMin: 60 });
        });
      };
      const semear = async (em: number) => {
        await env.withSecurityRulesDisabled(async (ctx) => {
          await setDoc(doc(ctx.firestore() as unknown as Firestore, 'agendamentosAvaliacao', idAg('ana', mesDe(em))), { alunoId: 'ana', em: Timestamp.fromMillis(em), mes: mesDe(em), criadaEm: Timestamp.fromMillis(1000) });
        });
      };
      const troca = (em: number) => ({ em: Timestamp.fromMillis(em), criadaEm: serverTimestamp() });
      it('aluno troca no mesmo mês para um horário livre', async () => {
        await livres(EM, NOVO);
        await semear(EM);
        await assertSucceeds(updateDoc(refA('ana', idAg()), troca(NOVO)));
      });
      it('não troca a menos de 24 h do horário antigo', async () => {
        const perto = minuto(Date.now()) + 23 * H;
        const novo = perto + 2 * H;
        await livres(perto, novo);
        await semear(perto);
        await assertFails(updateDoc(refA('ana', idAg('ana', mesDe(perto))), troca(novo)));
      });
      it('o novo passa nas conferências da criação: livres, 24 h, minuto cheio e criadaEm do servidor', async () => {
        await livres(EM, NOVO);
        await semear(EM);
        await assertFails(updateDoc(refA('ana', idAg()), troca(EM + 2 * H))); // 09:00 não é livre
        await assertFails(updateDoc(refA('ana', idAg()), troca(NOVO + 30_000)));
        await assertFails(updateDoc(refA('ana', idAg()), { em: Timestamp.fromMillis(NOVO) })); // criadaEm antigo
        await assertFails(updateDoc(refA('ana', idAg()), { em: Timestamp.fromMillis(NOVO), criadaEm: Timestamp.fromMillis(5) }));
        const perto = minuto(Date.now()) + 2 * H;
        await livres(EM, perto);
        await assertFails(updateDoc(refA('ana', idAg()), troca(perto)));
      });
      it('não troca o mês pelo update', async () => {
        const outroMes = EM + 35 * DIA; // mesmo dia da semana e hora: livre
        await livres(EM);
        await semear(EM);
        await assertFails(updateDoc(refA('ana', idAg()), troca(outroMes)));
        await assertFails(updateDoc(refA('ana', idAg()), { ...troca(outroMes), mes: mesDe(outroMes) }));
      });
      it('outro mês: lote apagar + criar passa', async () => {
        const outroMes = EM + 35 * DIA;
        await livres(EM);
        await semear(EM);
        const f = db('ana');
        const lote = writeBatch(f);
        lote.delete(doc(f, 'agendamentosAvaliacao', idAg()));
        lote.set(doc(f, 'agendamentosAvaliacao', idAg('ana', mesDe(outroMes))), ag({}, outroMes));
        await assertSucceeds(lote.commit());
      });
      it('outro aluno e anônimo não trocam', async () => {
        await livres(EM, NOVO);
        await semear(EM);
        await plano2('hi', hibrida(), 'bia');
        await assertFails(updateDoc(refA('bia', idAg()), troca(NOVO)));
        await assertFails(updateDoc(refA(undefined, idAg()), troca(NOVO)));
      });
    });
    it('coach agenda para qualquer aluno, sem livres, 24 h nem limite do plano', async () => {
      const perto = minuto(Date.now()) + 2 * H + 15 * 60000; // não é livre e está a menos de 24 h
      await assertSucceeds(setDoc(refA('coach', idAg('bia', mesDe(perto))), ag({ alunoId: 'bia' }, perto)));
      await assertSucceeds(setDoc(refA('coach', idAg('ana', mes, 3)), ag()));
      await assertFails(setDoc(refA('coach', idAg('ana', mes, 3)), ag({ mes: '2020-01' }))); // formato continua fechado
      await assertFails(setDoc(refA('coach', idAg('ana', mes, 4)), ag({ extra: 1 })));
      await assertFails(setDoc(refA('coach', 'qualquer'), ag()));
    });
    describe('ler e apagar', () => {
      const semear = async (em: number, id: string, alunoId = 'ana') => {
        await env.withSecurityRulesDisabled(async (ctx) => {
          await setDoc(doc(ctx.firestore() as unknown as Firestore, 'agendamentosAvaliacao', id), { alunoId, em: Timestamp.fromMillis(em), mes: mesDe(em), criadaEm: Timestamp.fromMillis(1000) });
        });
      };
      it('aluno lê só as dele; coach lê todas', async () => {
        await semear(EM, idAg());
        await assertSucceeds(getDocs(query(collection(db('ana'), 'agendamentosAvaliacao'), where('alunoId', '==', 'ana'))));
        await assertFails(getDocs(query(collection(db('bia'), 'agendamentosAvaliacao'), where('alunoId', '==', 'ana'))));
        await assertFails(getDoc(refA('bia', idAg())));
        await assertFails(getDocs(collection(db('ana'), 'agendamentosAvaliacao')));
        await assertSucceeds(getDocs(collection(db('coach'), 'agendamentosAvaliacao')));
        await assertFails(getDoc(refA(undefined, idAg())));
      });
      it('aluno apaga a própria com mais de 24 h e não com menos', async () => {
        await semear(EM, idAg());
        await assertSucceeds(deleteDoc(refA('ana', idAg())));
        const perto = minuto(Date.now()) + 23 * H;
        await semear(perto, idAg('ana', mesDe(perto)));
        await assertFails(deleteDoc(refA('ana', idAg('ana', mesDe(perto)))));
      });
      it('outro aluno não apaga; coach apaga qualquer uma', async () => {
        await semear(EM, idAg());
        await assertFails(deleteDoc(refA('bia', idAg())));
        const perto = minuto(Date.now()) + 2 * H;
        await semear(perto, idAg('ana', mesDe(perto)));
        await assertSucceeds(deleteDoc(refA('coach', idAg('ana', mesDe(perto)))));
        await assertSucceeds(deleteDoc(refA('coach', idAg())));
      });
    });
  });
  // Reposições (fase 6): desmarcacoes/{alunoId}_{AAAA-MM-DD}_{HHMM} e reposicoes/{mesmo id}.
  describe('reposições', () => {
    // Troca de tipo como o app faz: prova e update no mesmo lote (`updateDoc` sozinho é recusado). `extra`: campo a mais no update.
    const trocarTipo = async (id: string, novoTipo: string, extra: object = {}, uid = 'coach') => {
      let x: Record<string, unknown> = {};
      await env.withSecurityRulesDisabled(async (ctx) => { x = (await getDoc(doc(ctx.firestore() as unknown as Firestore, 'desmarcacoes', id))).data()!; });
      const f = db(uid);
      const b = writeBatch(f);
      b.set(doc(f, 'cancelamentosReposicao', id), { alunoId: x.alunoId, em: null, revisao: null, origemEm: x.em, tipo: x.tipo, marca: x.criadaEm, novoTipo, quando: serverTimestamp() });
      b.update(doc(f, 'desmarcacoes', id), { tipo: novoTipo, ...extra });
      return b.commit();
    };
    // desmarcacoes/{alunoId}_{AAAA-MM}_{n}: mês de SP da aula e n de 1 até reposicoesMes do plano (o coach vai a 99).
    const idAula = (uid: string, t: number, n = 1) => `${uid}_${new Date(t - 3 * H).toISOString().slice(0, 7)}_${n}`;
    beforeEach(() => env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore() as unknown as Firestore, 'planos', 'p1'), plano({ reposicoesMes: 2 })); }));
    const desm = (extra: object = {}, em = DE) => ({ alunoId: 'ana', em: Timestamp.fromMillis(em), tipo: 'repoe', criadaEm: serverTimestamp(), ...extra });
    const repo = (extra: object = {}, em = PARA) => ({ alunoId: 'ana', em: Timestamp.fromMillis(em), criadaEm: serverTimestamp(), ...extra });
    const refD = (uid: string | undefined, id: string) => doc(db(uid), 'desmarcacoes', id);
    const refR = (uid: string | undefined, id: string) => doc(db(uid), 'reposicoes', id);
    const admin = (fn: (a: Firestore) => Promise<unknown>) => env.withSecurityRulesDisabled(async (ctx) => { await fn(ctx.firestore() as unknown as Firestore); });
    const semearD = (id: string, extra: object = {}, em = DE) =>
      admin((a) => setDoc(doc(a, 'desmarcacoes', id), { alunoId: 'ana', em: Timestamp.fromMillis(em), tipo: 'repoe', criadaEm: Timestamp.fromMillis(1000), ...extra }));
    const semearR = (id: string, em = PARA) => admin((a) => setDoc(doc(a, 'reposicoes', id), { alunoId: 'ana', em: Timestamp.fromMillis(em), criadaEm: Timestamp.fromMillis(1000) }));

    describe('desmarcação (criar)', () => {
      it('aluno desmarca um horário fixo a 24 h ou mais', async () => {
        await assertSucceeds(setDoc(refD('ana', idAula('ana', DE)), desm()));
      });
      it('o id é o aluno, o mês de SP da aula e n; n respeita reposicoesMes do plano', async () => {
        await assertFails(setDoc(refD('ana', 'qualquer'), desm()));
        await assertFails(setDoc(refD('ana', idAula('ana', DE + 40 * DIA)), desm())); // mês errado para a aula (a menos que caia no mesmo mês)
        await assertFails(setDoc(refD('ana', idAula('bia', DE)), desm()));
        await assertFails(setDoc(refD('ana', idAula('ana', DE, 0)), desm()));
        await assertFails(setDoc(refD('ana', idAula('ana', DE, 3)), desm())); // p1 dá 2 por mês
        await assertFails(setDoc(refD('ana', `ana_${idAula('ana', DE).split('_')[1]}_01`), desm())); // n canônico
        await assertSucceeds(setDoc(refD('ana', idAula('ana', DE, 2)), desm()));
      });
      it('plano sem reposicoesMes (0) não deixa o aluno desmarcar', async () => {
        await admin((a) => setDoc(doc(a, 'planos', 'p1'), plano()));
        await assertFails(setDoc(refD('ana', idAula('ana', DE)), desm()));
      });
      it('só tipo repoe para o aluno; cancelada e falta são do coach', async () => {
        await assertFails(setDoc(refD('ana', idAula('ana', DE)), desm({ tipo: 'cancelada' })));
        await assertFails(setDoc(refD('ana', idAula('ana', DE)), desm({ tipo: 'falta' })));
        await assertFails(setDoc(refD('ana', idAula('ana', DE)), desm({ tipo: 'x' })));
      });
      it('recusa horário fora dos fixos, segundos e menos de 24 h', async () => {
        await assertFails(setDoc(refD('ana', idAula('ana', DE + H)), desm({}, DE + H))); // 19:00 não é fixo
        await assertFails(setDoc(refD('ana', idAula('ana', DE)), desm({ em: Timestamp.fromMillis(DE + 30_000) })));
        const perto = minuto(Date.now()) + 23 * H;
        await preparar(perto, PARA);
        await assertFails(setDoc(refD('ana', idAula('ana', perto)), desm({}, perto)));
        const dia25 = minuto(Date.now()) + 25 * H;
        await preparar(dia25, PARA);
        await admin((a) => setDoc(doc(a, 'planos', 'p1'), plano({ reposicoesMes: 2 })));
        await assertSucceeds(setDoc(refD('ana', idAula('ana', dia25)), desm({}, dia25)));
      });
      it('campos fechados e criadaEm do servidor', async () => {
        await assertFails(setDoc(refD('ana', idAula('ana', DE)), desm({ extra: 1 })));
        await assertFails(setDoc(refD('ana', idAula('ana', DE)), desm({ criadaEm: Timestamp.fromMillis(5) })));
        await assertFails(setDoc(refD('ana', idAula('ana', DE)), desm({ alunoId: 'bia' })));
      });
      it('consultoria, sem plano, plano desativado e aluno não liberado são recusados', async () => {
        const { aulasSemana: _a, remarcacoesSemana: _r, ...semAulas } = plano();
        await admin(async (a) => {
          await setDoc(doc(a, 'planos', 'on'), { ...semAulas, tipo: 'online' });
          await setDoc(doc(a, 'usuarios', 'ana'), { ...usuarios.ana, planoId: 'on' });
        });
        await assertFails(setDoc(refD('ana', idAula('ana', DE)), desm()));
        await assertFails(setDoc(refD('bia', idAula('bia', DE)), desm({ alunoId: 'bia' }))); // plano desativado
        await assertFails(setDoc(refD('exp', idAula('exp', DE)), desm({ alunoId: 'exp' }))); // vencido
        await admin((a) => setDoc(doc(a, 'usuarios', 'ana'), { ...usuarios.ana }));
        await assertFails(setDoc(refD('ana', idAula('ana', DE)), desm())); // sem planoId
      });
      it('plano pacote e sem tipo desmarcam', async () => {
        await admin(async (a) => {
          await setDoc(doc(a, 'planos', 'pa'), plano({ tipo: 'pacote', aulasPacote: 10, reposicoesMes: 1 }));
          await setDoc(doc(a, 'usuarios', 'ana'), { ...usuarios.ana, planoId: 'pa' });
        });
        await assertSucceeds(setDoc(refD('ana', idAula('ana', DE)), desm()));
      });
      it('coach cria qualquer tipo para qualquer aluno, sem fixos nem 24 h, mas com campos fechados', async () => {
        const perto = minuto(Date.now()) + 2 * H + 15 * 60000;
        for (const tipo of ['repoe', 'cancelada', 'falta']) {
          await assertSucceeds(setDoc(refD('coach', idAula('bia', perto)), desm({ alunoId: 'bia', tipo }, perto)));
          await admin((a) => deleteDoc(doc(a, 'desmarcacoes', idAula('bia', perto))));
        }
        await assertFails(setDoc(refD('coach', idAula('bia', perto)), desm({ alunoId: 'bia', extra: 1 }, perto)));
        await assertSucceeds(setDoc(refD('coach', idAula('bia', perto, 99)), desm({ alunoId: 'bia', tipo: 'falta' }, perto))); // sem limite do plano
        await assertFails(setDoc(refD('coach', idAula('bia', perto, 100)), desm({ alunoId: 'bia' }, perto)));
        await assertFails(setDoc(refD('coach', idAula('bia', perto, 0)), desm({ alunoId: 'bia' }, perto)));
        await assertFails(setDoc(refD('coach', 'qualquer'), desm({ alunoId: 'bia' }, perto)));
        await assertFails(setDoc(refD('coach', idAula('bia', perto)), desm({ alunoId: 'bia', criadaEm: Timestamp.fromMillis(5) }, perto)));
      });
      it('anônimo não cria', async () => {
        await assertFails(setDoc(refD(undefined, idAula('ana', DE)), desm()));
      });
    });

    // Apaga a desmarcação como o app: com a prova do que está lá, na mesma operação.
    const apagarD = async (uid: string, id: string) => {
      let d: Record<string, unknown> | undefined;
      await admin(async (a) => { d = (await getDoc(doc(a, 'desmarcacoes', id))).data(); });
      const f = db(uid);
      const b = writeBatch(f);
      b.set(doc(f, 'cancelamentosReposicao', id), { alunoId: d!.alunoId, em: null, revisao: null, origemEm: d!.em, tipo: d!.tipo, marca: d!.criadaEm, quando: serverTimestamp() });
      b.delete(doc(f, 'desmarcacoes', id));
      return b.commit();
    };

    describe('desmarcação (ler, alterar e apagar)', () => {
      it('aluno lê só as dele; coach lê todas', async () => {
        await semearD(idAula('ana', DE));
        await assertSucceeds(getDocs(query(collection(db('ana'), 'desmarcacoes'), where('alunoId', '==', 'ana'))));
        await assertFails(getDocs(query(collection(db('bia'), 'desmarcacoes'), where('alunoId', '==', 'ana'))));
        await assertFails(getDocs(collection(db('ana'), 'desmarcacoes')));
        await assertFails(getDoc(refD('bia', idAula('ana', DE))));
        await assertSucceeds(getDocs(collection(db('coach'), 'desmarcacoes')));
      });
      it('aluno não altera; coach só troca o tipo', async () => {
        const id = idAula('ana', DE);
        await semearD(id);
        await assertFails(updateDoc(refD('ana', id), { tipo: 'cancelada' }));
        await assertFails(trocarTipo(id, 'cancelada', {}, 'ana'));
        await assertFails(updateDoc(refD('coach', id), { tipo: 'cancelada' })); // sem a prova (app antigo)
        await assertSucceeds(trocarTipo(id, 'cancelada'));
        await assertSucceeds(trocarTipo(id, 'falta'));
        await assertFails(trocarTipo(id, 'x'));
        await assertFails(trocarTipo(id, 'repoe', { em: Timestamp.fromMillis(DE + DIA) }));
        await assertFails(trocarTipo(id, 'repoe', { alunoId: 'bia' }));
        await assertFails(trocarTipo(id, 'repoe', { extra: 1 }));
      });
      it('aluno apaga a própria repoe a mais de 24 h e sem reposição ligada', async () => {
        const id = idAula('ana', DE);
        await semearD(id);
        await semearR(id);
        await assertFails(apagarD('ana', id)); // tem reposição
        await admin((a) => deleteDoc(doc(a, 'reposicoes', id)));
        await assertSucceeds(apagarD('ana', id));
      });
      it('aluno não apaga com menos de 24 h, de outro aluno nem cancelada/falta; coach apaga qualquer uma', async () => {
        const perto = minuto(Date.now()) + 23 * H;
        await semearD(idAula('ana', perto, 2), {}, perto);
        await assertFails(apagarD('ana', idAula('ana', perto, 2)));
        const id = idAula('ana', DE);
        await semearD(id);
        await assertFails(apagarD('bia', id));
        await trocarTipo(id, 'falta');
        await assertFails(apagarD('ana', id));
        await assertSucceeds(apagarD('coach', id));
        await assertSucceeds(apagarD('coach', idAula('ana', perto, 2)));
      });
    });

    const origem = (em = DE, uid = 'ana') => `${uid}_${em}`;
    const lote = (uid: string, o: { id?: string; d?: object | null; r?: object; trava?: object | null; idTrava?: string } = {}) => {
      const f = db(uid); // o lote exige a mesma instância em todas as referências
      const id = o.id ?? idAula('ana', DE);
      const l = writeBatch(f);
      if (o.d !== null) l.set(doc(f, 'desmarcacoes', id), o.d ?? desm());
      l.set(doc(f, 'reposicoes', id), o.r ?? repo());
      if (o.trava !== null) l.set(doc(f, 'origensReposicao', o.idTrava ?? origem()), o.trava ?? { alunoId: 'ana', desmarcacaoId: id });
      return l.commit();
    };
    const ler = async (colecao: string, id = idAula('ana', DE)) => {
      let v: Record<string, unknown> | undefined;
      await admin(async (a) => { v = (await getDoc(doc(a, colecao, id))).data(); });
      return v;
    };

    // Como o app apaga a reposição: a prova do estado atual no mesmo lote (tests/cancelamento.test.ts).
    const comProva = async (f: ReturnType<typeof db>, b: ReturnType<typeof writeBatch>, id: string, novoTipo?: string) => {
      const [r, d] = [await ler('reposicoes', id), await ler('desmarcacoes', id)];
      b.set(doc(f, 'cancelamentosReposicao', id), { alunoId: r!.alunoId, em: r!.em, revisao: r!.criadaEm, origemEm: d?.em ?? null, tipo: d?.tipo ?? null, marca: d?.criadaEm ?? null, ...(novoTipo && { novoTipo }), quando: serverTimestamp() });
      b.delete(doc(f, 'reposicoes', id));
    };
    // A revisão que a tela captura da reposição atual.
    const rev = async (id: string) => (await ler('reposicoes', id))?.criadaEm as Timestamp | undefined;
    const revM = async (id: string) => (await ler('desmarcacoes', id))?.criadaEm as Timestamp | undefined;
    const cancelar = async (uid: string, id: string) => {
      const f = db(uid);
      const b = writeBatch(f);
      await comProva(f, b, id);
      return b.commit();
    };

    describe('reposição atômica e única por aula de origem', () => {
      const id = idAula('ana', DE);
      const id2 = idAula('ana', DE, 2);
      it('coach grava as três de uma vez, inclusive com destino no passado e fora da semana', async () => {
        await assertSucceeds(lote('coach', { r: repo({}, DE - 30 * DIA) }));
        expect(await ler('origensReposicao', origem())).toEqual({ alunoId: 'ana', desmarcacaoId: id });
      });
      it('destino recusado não deixa desmarcação nem trava', async () => {
        await assertFails(lote('coach', { r: repo({ alunoId: 'bia' }) }));
        expect(await ler('desmarcacoes')).toBeUndefined();
        expect(await ler('origensReposicao', origem())).toBeUndefined();
      });
      it('replay não duplica nem muda o destino', async () => {
        await assertSucceeds(lote('coach'));
        await assertFails(lote('coach', { r: repo({}, PARA + DIA) }));
        expect((await ler('reposicoes'))!.em).toEqual(Timestamp.fromMillis(PARA));
      });
      it('mesma origem com outro n (dois aparelhos) é recusada', async () => {
        await assertSucceeds(lote('coach'));
        await assertFails(lote('coach', { id: id2 }));
        expect(await ler('reposicoes', id2)).toBeUndefined();
      });
      it('origem com trava viva recusa outro n até de tela antiga sem trava', async () => {
        await assertSucceeds(lote('coach'));
        await assertFails(lote('coach', { id: id2, trava: null }));
        await assertFails(setDoc(refD('coach', id2), desm()));
        await assertFails(setDoc(refD('ana', id2), desm()));
        expect(await ler('reposicoes', id2)).toBeUndefined();
        expect(await ler('desmarcacoes', id2)).toBeUndefined();
        await assertSucceeds(setDoc(refD('coach', id2), desm({ tipo: 'cancelada' })));
        await assertFails(updateDoc(refD('coach', id2), { tipo: 'repoe' }));
      });
      it('coach só desfaz ou troca o tipo de crédito com reposição quando remove o destino junto', async () => {
        await assertSucceeds(lote('coach'));
        await assertFails(deleteDoc(refD('coach', id)));
        await assertFails(updateDoc(refD('coach', id), { tipo: 'falta' }));
        const f = db('coach');
        const b = writeBatch(f);
        await comProva(f, b, id, 'falta');
        b.update(doc(f, 'desmarcacoes', id), { tipo: 'falta' });
        await assertSucceeds(b.commit());
        expect(await ler('reposicoes')).toBeUndefined();
        expect((await ler('desmarcacoes'))!.tipo).toBe('falta');
        await assertFails(deleteDoc(refD('coach', id)));
        await assertSucceeds(apagarD('coach', id));
      });
      it('coach pode apagar o crédito e destino numa ação unificada, incluindo o legado sem trava', async () => {
        await assertSucceeds(lote('coach', { trava: null }));
        await assertFails(deleteDoc(refD('coach', id)));
        const f = db('coach');
        const b = writeBatch(f);
        await comProva(f, b, id);
        b.delete(doc(f, 'desmarcacoes', id));
        await assertSucceeds(b.commit());
        expect(await ler('desmarcacoes')).toBeUndefined();
        expect(await ler('reposicoes')).toBeUndefined();
      });
      it('app publicado ainda apaga o aluno: créditos antes das reposições, em lote grande, só com o pedido de exclusão', async () => {
        const itens = Array.from({ length: 25 }, (_, i) => ({ em: DE - i * 7 * DIA, id: `ana_antigo_${i}` }));
        for (const x of itens) { await semearD(x.id, {}, x.em); await semearR(x.id); }
        const lote = () => {
          const f = db('coach');
          const b = writeBatch(f);
          for (const x of itens) b.delete(doc(f, 'desmarcacoes', x.id));
          return b.commit();
        };
        await assertFails(lote()); // sem pedido de exclusão, a proteção do destino continua
        await assertSucceeds(setDoc(doc(db('coach'), 'exclusoes', 'ana'), { em: serverTimestamp() }));
        await assertSucceeds(lote());
        await assertFails(deleteDoc(refD('bia', itens[0].id)));
      });
      it('limpeza em lotes pequenos: apagar destinos, créditos e travas nessa ordem', async () => {
        const f = db('coach');
        const itens = Array.from({ length: 5 }, (_, i) => {
          const em = DE + i * H;
          return { em, id: idAula('ana', em, i + 1) };
        });
        for (const x of itens) await assertSucceeds(lote('coach', { id: x.id, d: desm({}, x.em), idTrava: origem(x.em) }));
        await assertSucceeds(setDoc(doc(f, 'exclusoes', 'ana'), { em: serverTimestamp() }));
        for (const col of ['reposicoes', 'desmarcacoes', 'origensReposicao']) {
          const b = writeBatch(f);
          for (const x of itens) b.delete(doc(f, col, col === 'origensReposicao' ? origem(x.em) : x.id));
          await assertSucceeds(b.commit());
        }
        for (const x of itens) {
          expect(await ler('reposicoes', x.id)).toBeUndefined();
          expect(await ler('desmarcacoes', x.id)).toBeUndefined();
          expect(await ler('origensReposicao', origem(x.em))).toBeUndefined();
        }
      });
      it('trava tem de ser da própria origem, do próprio aluno e com reposição', async () => {
        await assertFails(lote('coach', { idTrava: origem(DE + H) }));
        await assertFails(lote('coach', { trava: { alunoId: 'bia', desmarcacaoId: id } }));
        await assertFails(lote('coach', { trava: { alunoId: 'ana', desmarcacaoId: id, extra: 1 } }));
        await assertFails(setDoc(doc(db('ana'), 'origensReposicao', origem()), { alunoId: 'ana', desmarcacaoId: id }));
        await assertFails(setDoc(doc(db('coach'), 'origensReposicao', origem()), { alunoId: 'ana', desmarcacaoId: id }));
      });
      it('trava não é solta enquanto a reposição existe', async () => {
        await assertSucceeds(lote('coach'));
        await assertFails(deleteDoc(doc(db('coach'), 'origensReposicao', origem())));
        await assertFails(deleteDoc(doc(db('ana'), 'origensReposicao', origem())));
      });
      it('depois de cancelar, o mesmo crédito é remarcado (8 = 7 + 1)', async () => {
        await assertSucceeds(lote('coach'));
        await assertSucceeds(cancelar('ana', id));
        await assertSucceeds(lote('ana', { d: null, r: repo({}, PARA) }));
      });
      it('depois de desfazer, outra marcação da mesma origem assume a trava', async () => {
        await assertSucceeds(lote('coach'));
        await admin(async (a) => { await deleteDoc(doc(a, 'reposicoes', id)); await deleteDoc(doc(a, 'desmarcacoes', id)); });
        await assertSucceeds(lote('coach', { id: id2 }));
      });
      it('lote que troca para cancelada não ganha reposição', async () => {
        await assertFails(lote('coach', { d: desm({ tipo: 'cancelada' }) }));
      });
    });

    describe('gravação usada pelo app (reporAula.ts)', () => {
      const ids = [idAula('ana', DE), idAula('ana', DE, 2), idAula('ana', DE, 3)];
      const pedir = (novoEm = PARA, lista = ids, banco = db('coach')) => reporNaOrigem(banco, { alunoId: 'ana', origemEm: DE, novoEm, ids: lista });
      const quantas = async (colecao: string) => {
        let n = 0;
        await admin(async (a) => { n = (await getDocs(collection(a, colecao))).size; });
        return n;
      };
      it('repetir o mesmo pedido devolve o mesmo resultado; outro destino pede conciliação', async () => {
        expect(await pedir()).toEqual({ id: ids[0], ja: false });
        expect(await pedir()).toEqual({ id: ids[0], ja: true });
        await expect(pedir(PARA + DIA)).rejects.toThrow(OrigemReposta);
        expect([await quantas('desmarcacoes'), await quantas('reposicoes')]).toEqual([1, 1]);
      });
      it('dois aparelhos ao mesmo tempo, com n diferentes: só uma reposição', async () => {
        const r = await Promise.allSettled([pedir(PARA, [ids[0]]), pedir(PARA + DIA, [ids[1]])]);
        expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
        expect([await quantas('desmarcacoes'), await quantas('reposicoes'), await quantas('origensReposicao')]).toEqual([1, 1, 1]);
      });
      it('n tomado por outra aula: usa o seguinte; crédito existente é reaproveitado', async () => {
        await semearD(ids[0], {}, DE - 7 * DIA);
        await semearD(ids[1]);
        expect((await pedir()).id).toBe(ids[1]);
        expect(await quantas('desmarcacoes')).toBe(2);
      });
      it('reposição anterior à trava não é duplicada pelo crédito dela', async () => {
        await semearD(ids[0]);
        await semearR(ids[0]);
        expect(await pedir()).toEqual({ id: ids[0], ja: true });
        await expect(pedir(PARA + DIA)).rejects.toThrow(OrigemReposta);
      });
      it('trava obsoleta não confirma a reposição de outra origem que reaproveitou o n', async () => {
        await pedir(PARA, [ids[0]]);
        const f = db('coach');
        const b = writeBatch(f);
        await comProva(f, b, ids[0]);
        b.delete(doc(f, 'desmarcacoes', ids[0]));
        await assertSucceeds(b.commit());
        const outra = DE + H;
        const outroId = idAula('ana', outra);
        await reporNaOrigem(db('coach'), { alunoId: 'ana', origemEm: outra, novoEm: PARA, ids: [outroId] });
        expect(await pedir(PARA, [ids[1]])).toEqual({ id: ids[1], ja: false });
        expect(await ler('origensReposicao', origem())).toEqual({ alunoId: 'ana', desmarcacaoId: ids[1] });
        expect(await ler('origensReposicao', origem(outra))).toEqual({ alunoId: 'ana', desmarcacaoId: outroId });
      });
      it('cancelar reposição preserva o crédito original mesmo com outro n candidato', async () => {
        await pedir(PARA, [ids[0]]);
        await cancelar('coach', ids[0]);
        expect(await pedir(PARA, [ids[1]])).toEqual({ id: ids[0], ja: false });
        expect(await quantas('desmarcacoes')).toBe(1);
      });
      it('replay de aluno não aceita destino igual ligado a outra origem', async () => {
        await semearD(ids[0]);
        await reporCredito(db('ana'), { alunoId: 'ana', desmarcacaoId: ids[0], origemEm: DE, novoEm: PARA });
        await assertFails(reporCredito(db('ana'), { alunoId: 'ana', desmarcacaoId: ids[0], origemEm: DE + H, novoEm: PARA }));
        expect(await quantas('reposicoes')).toBe(1);
      });
      it('conciliar legado repetido: desfaz só a marcação escolhida, nunca a última nem uma que mudou', async () => {
        await semearD(ids[0]);
        await semearD(ids[1]);
        await semearR(ids[0]);
        await semearR(ids[1], PARA + DIA);
        const desfazer = async (id: string, repoEm: number | null, banco = db('coach')) =>
          desfazerRepetida(banco, { id, alunoId: 'ana', origemEm: DE, outros: ids, repoEm, repoRev: await rev(id), marcaRev: await revM(id) });
        await expect(desfazer(ids[1], PARA)).rejects.toThrow('mudou'); // a tela mostrava outra reposição
        await expect(desfazer(ids[1], PARA + DIA, db('ana'))).rejects.toThrow(); // aluno não apaga (passado/24 h)
        expect([await quantas('desmarcacoes'), await quantas('reposicoes')]).toEqual([2, 2]);
        await desfazer(ids[1], PARA + DIA);
        expect(await ler('reposicoes', ids[0])).toBeDefined();
        expect(await ler('desmarcacoes', ids[1])).toBeUndefined();
        await expect(desfazer(ids[0], PARA)).rejects.toThrow('mudou'); // sobrou só uma
        expect([await quantas('desmarcacoes'), await quantas('reposicoes')]).toEqual([1, 1]);
      });
      it('conciliar em dois aparelhos, cada um tirando uma: sempre sobra uma', async () => {
        await semearD(ids[0]);
        await semearD(ids[1]);
        const r = await Promise.allSettled(ids.slice(0, 2).map(async (id) =>
          desfazerRepetida(db('coach'), { id, alunoId: 'ana', origemEm: DE, outros: ids, repoEm: null, repoRev: undefined, marcaRev: await revM(id) })));
        expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
        expect(await quantas('desmarcacoes')).toBe(1);
      });
      it('reposição única (inclusive do app antigo, sem trava): desfaz só a marcação mostrada', async () => {
        await semearD(ids[0]);
        await semearR(ids[0]);
        const desfazer = async (repoEm: number | null, banco = db('coach')) =>
          desfazerRepetida(banco, { id: ids[0], alunoId: 'ana', origemEm: DE, outros: [ids[0]], repoEm, repoRev: await rev(ids[0]), marcaRev: await revM(ids[0]) });
        await expect(desfazer(PARA + DIA)).rejects.toThrow('mudou'); // outro aparelho trocou o horário
        await expect(desfazer(null)).rejects.toThrow('mudou'); // sem reposição não é por aqui
        await expect(desfazer(PARA, db('ana'))).rejects.toThrow();
        await cancelar('coach', ids[0]); // outro aparelho cancelou a reposição
        await expect(desfazer(PARA)).rejects.toThrow('mudou');
        await semearR(ids[0]);
        expect([await quantas('desmarcacoes'), await quantas('reposicoes')]).toEqual([1, 1]);
        await desfazer(PARA);
        expect([await quantas('desmarcacoes'), await quantas('reposicoes')]).toEqual([0, 0]);
        await expect(desfazer(PARA)).rejects.toThrow('mudou');
      });
      it('linha riscada (sem reposição): confirma tipo e ausência de destino, sem apagar o que mudou', async () => {
        await semearD(ids[0]);
        const desfazer = async (tipo: 'repoe' | 'cancelada' | 'falta') =>
          desfazerRepetida(db('coach'), { id: ids[0], alunoId: 'ana', origemEm: DE, tipo, outros: [ids[0]], repoEm: null, repoRev: undefined, marcaRev: await revM(ids[0]) });
        await semearR(ids[0]); // outro aparelho marcou a reposição
        await expect(desfazer('repoe')).rejects.toThrow('mudou');
        await cancelar('coach', ids[0]);
        await admin((a) => updateDoc(doc(a, 'desmarcacoes', ids[0]), { tipo: 'cancelada' })); // outro aparelho trocou o tipo
        await expect(desfazer('repoe')).rejects.toThrow('mudou');
        expect(await quantas('desmarcacoes')).toBe(1);
        await desfazer('cancelada');
        expect(await quantas('desmarcacoes')).toBe(0);
      });
      it('reposição única com trava: desfeita, a mesma aula pode ser reposta de novo', async () => {
        await pedir(PARA, [ids[0]]);
        await desfazerRepetida(db('coach'), { id: ids[0], alunoId: 'ana', origemEm: DE, outros: [ids[0]], repoEm: PARA, repoRev: await rev(ids[0]), marcaRev: await revM(ids[0]) });
        expect(await pedir(PARA + DIA, [ids[1]])).toEqual({ id: ids[1], ja: false });
        expect(await quantas('reposicoes')).toBe(1);
      });
      it('trocar o tipo: confere o vínculo atual; divergindo, nada muda; senão troca e leva a reposição', async () => {
        await semearD(ids[0]);
        await semearR(ids[0]);
        const novoId = idAula('ana', DE, 50);
        const trocar = async (repoEm: number | null, tipo: 'repoe' | 'falta' = 'repoe') =>
          trocarMarcacao(db('coach'), { id: ids[0], alunoId: 'ana', origemEm: DE, tipo, repoEm, repoRev: await rev(ids[0]), marcaRev: await revM(ids[0]), novoTipo: 'cancelada', novoId });
        await expect(trocar(null)).rejects.toThrow('mudou'); // outro aparelho marcou a reposição
        await expect(trocar(PARA + DIA)).rejects.toThrow('mudou'); // outro aparelho trocou o destino
        await expect(trocar(PARA, 'falta')).rejects.toThrow('mudou'); // outro aparelho trocou o tipo
        expect([await quantas('desmarcacoes'), await quantas('reposicoes')]).toEqual([1, 1]);
        await trocar(PARA);
        expect(await ler('desmarcacoes', ids[0])).toBeUndefined();
        expect((await ler('desmarcacoes', novoId))?.tipo).toBe('cancelada');
        expect(await quantas('reposicoes')).toBe(0);
        await trocarMarcacao(db('coach'), { id: novoId, alunoId: 'ana', origemEm: DE, tipo: 'cancelada', repoEm: null, repoRev: undefined, marcaRev: await revM(novoId), novoTipo: 'falta', novoId });
        expect((await ler('desmarcacoes', novoId))?.tipo).toBe('falta');
      });
      it('apagar reposição: só a mostrada, ligada à mesma aula; aluno e coach', async () => {
        await semearD(ids[0]);
        await semearR(ids[0]);
        const apagar = async (repoEm: number, origemEm: number | undefined = DE, banco = db('coach')) =>
          apagarReposicao(banco, { id: ids[0], alunoId: 'ana', repoEm, repoRev: await rev(ids[0]), marcaRev: await revM(ids[0]), origemEm });
        await expect(apagar(PARA + DIA)).rejects.toThrow('mudou'); // trocaram o destino
        await expect(apagar(PARA, DE + H)).rejects.toThrow('mudou'); // o id agora é de outra aula
        expect(await quantas('reposicoes')).toBe(1);
        await apagar(PARA, DE, db('ana'));
        expect([await quantas('desmarcacoes'), await quantas('reposicoes')]).toEqual([1, 0]); // o crédito volta
        await expect(apagar(PARA)).rejects.toThrow('mudou');
      });
      it('apagar sem conhecer a origem: o mesmo id/aluno/destino pode ser de outra aula, então aborta se há crédito', async () => {
        await semearD(ids[0], {}, DE + H); // o n foi reaproveitado por outra aula
        await semearR(ids[0]);
        const semOrigem = async (banco = db('coach')) => apagarReposicao(banco, { id: ids[0], alunoId: 'ana', repoEm: PARA, repoRev: await rev(ids[0]), marcaRev: await revM(ids[0]) });
        await expect(semOrigem()).rejects.toThrow('mudou');
        await expect(semOrigem(db('ana'))).rejects.toThrow('mudou');
        expect([await quantas('desmarcacoes'), await quantas('reposicoes')]).toEqual([1, 1]);
      });
      it('reposição legada órfã (sem crédito): o coach ainda apaga; o aluno não prova o vínculo e nada sai', async () => {
        await semearR(ids[0]);
        const orfa = async (banco = db('coach')) => apagarReposicao(banco, { id: ids[0], alunoId: 'ana', repoEm: PARA, repoRev: await rev(ids[0]), marcaRev: await revM(ids[0]) });
        await expect(orfa(db('ana'))).rejects.toThrow();
        expect(await quantas('reposicoes')).toBe(1);
        await orfa();
        expect(await quantas('reposicoes')).toBe(0);
      });
      it('legado incoerente (crédito que já não é repoe): o coach apaga informando o tipo que vê', async () => {
        await semearD(ids[0]);
        await semearR(ids[0]);
        await admin((a) => updateDoc(doc(a, 'desmarcacoes', ids[0]), { tipo: 'falta' }));
        await apagarReposicao(db('coach'), { id: ids[0], alunoId: 'ana', repoEm: PARA, repoRev: await rev(ids[0]), marcaRev: await revM(ids[0]), origemEm: DE, tipo: 'falta' });
        expect([await quantas('desmarcacoes'), await quantas('reposicoes')]).toEqual([1, 0]);
      });
      it('número novo já ocupado: a troca não sobrescreve a outra marcação nem apaga a antiga', async () => {
        const novoId = idAula('ana', DE, 50);
        await semearD(ids[0]);
        await semearR(ids[0]);
        await semearD(novoId, { tipo: 'falta' }, DE + H);
        await expect(trocarMarcacao(db('coach'), { id: ids[0], alunoId: 'ana', origemEm: DE, tipo: 'repoe', repoEm: PARA, repoRev: await rev(ids[0]), marcaRev: await revM(ids[0]), novoTipo: 'cancelada', novoId }))
          .rejects.toThrow('mudou');
        expect((await ler('desmarcacoes', novoId))?.tipo).toBe('falta');
        expect([await quantas('desmarcacoes'), await quantas('reposicoes')]).toEqual([2, 1]);
        // Prova nas regras, sem a guarda: gravar por cima é recusado (o `criadaEm` mudaria).
        await assertFails(setDoc(refD('coach', novoId), { alunoId: 'ana', em: Timestamp.fromMillis(DE + H), tipo: 'falta', criadaEm: serverTimestamp() }));
      });
      describe('Cancelada ↔ Faltou exige a prova da intenção', () => {
        const id = idAula('ana', DE, 50);
        const tela = async () => ({ id, alunoId: 'ana', origemEm: DE, tipo: 'cancelada' as const, repoEm: null, repoRev: undefined, marcaRev: await revM(id), novoTipo: 'falta' as const, novoId: id });
        const tipo = async () => (await ler('desmarcacoes', id))?.tipo;
        // Troca à mão: prova e update no mesmo lote, com um campo da prova trocado (`muda`).
        const lote = async (muda: Record<string, unknown> = {}, novoTipo = 'falta', quem = 'coach', tira?: string) => {
          const x = (await ler('desmarcacoes', id))!;
          const f = db(quem);
          const prova: Record<string, unknown> = { alunoId: x.alunoId, em: null, revisao: null, origemEm: x.em, tipo: x.tipo, marca: x.criadaEm, novoTipo, quando: serverTimestamp(), ...muda };
          if (tira) delete prova[tira];
          const b = writeBatch(f);
          b.set(doc(f, 'cancelamentosReposicao', id), prova);
          b.update(doc(f, 'desmarcacoes', id), { tipo: novoTipo });
          return b.commit();
        };
        beforeEach(async () => { await semearD(id, { tipo: 'cancelada' }); });

        it('o update direto do app antigo é recusado, nos dois sentidos', async () => {
          await assertFails(updateDoc(refD('coach', id), { tipo: 'falta' }));
          await assertFails(updateDoc(refD('coach', id), { tipo: 'repoe' }));
          await admin((a) => updateDoc(doc(a, 'desmarcacoes', id), { tipo: 'falta' }));
          await assertFails(updateDoc(refD('coach', id), { tipo: 'cancelada' }));
          expect(await tipo()).toBe('falta');
        });
        it('a troca legítima grava o tipo e a prova; vai e volta', async () => {
          await trocarMarcacao(db('coach'), await tela());
          expect(await tipo()).toBe('falta');
          expect(await ler('cancelamentosReposicao', id)).toMatchObject({ tipo: 'cancelada', novoTipo: 'falta' });
          await trocarMarcacao(db('coach'), { ...(await tela()), tipo: 'falta', novoTipo: 'cancelada' });
          expect(await tipo()).toBe('cancelada');
        });
        it('prova que não bate em um campo é recusada', async () => {
          const x = (await ler('desmarcacoes', id))!;
          const c = x.criadaEm as Timestamp;
          const vizinha = new Timestamp(c.seconds, c.nanoseconds + 1000); // 1 microssegundo: a menor diferença que o Firestore guarda
          for (const muda of [{ alunoId: 'bia' }, { origemEm: Timestamp.fromMillis(DE + H) }, { tipo: 'falta' }, { marca: vizinha }, { marca: null },
            { novoTipo: 'repoe' }, { quando: Timestamp.now() }, { em: Timestamp.fromMillis(PARA) }, { extra: 1 }]) await assertFails(lote(muda));
          await assertFails(lote({}, 'falta', 'coach', 'novoTipo'));
          await assertFails(lote({}, 'falta', 'ana'));
          expect(await tipo()).toBe('cancelada');
          await assertSucceeds(lote());
        });
        it('a prova não existe sozinha nem serve duas vezes', async () => {
          await lote();
          await admin((a) => updateDoc(doc(a, 'desmarcacoes', id), { tipo: 'cancelada' }));
          await assertFails(updateDoc(refD('coach', id), { tipo: 'falta' })); // a prova antiga continua lá
          await assertFails(setDoc(doc(db('coach'), 'cancelamentosReposicao', id), { ...(await ler('cancelamentosReposicao', id))!, quando: serverTimestamp() }));
        });
        it('recriada idêntica: a confirmação da tela antiga é recusada', async () => {
          const antiga = await tela();
          await admin((a) => deleteDoc(doc(a, 'desmarcacoes', id)));
          await semearD(id, { tipo: 'cancelada', criadaEm: Timestamp.fromMillis(2000) }); // mesmos campos, outra revisão
          await expect(trocarMarcacao(db('coach'), antiga)).rejects.toThrow('mudou');
          await assertFails(lote({ marca: antiga.marcaRev }));
          expect(await tipo()).toBe('cancelada');
        });
        it('repetir o mesmo pedido já aplicado não grava de novo', async () => {
          const antiga = await tela();
          await trocarMarcacao(db('coach'), antiga);
          const antes = await ler('cancelamentosReposicao', id);
          await expect(trocarMarcacao(db('coach'), antiga)).rejects.toThrow('mudou');
          expect(await ler('cancelamentosReposicao', id)).toEqual(antes);
          expect(await tipo()).toBe('falta');
        });
        it('com reposição ligada ao mesmo número, a troca à mão é recusada', async () => {
          await semearR(id);
          await assertFails(lote());
          expect(await tipo()).toBe('cancelada');
        });
      });
      it('crédito: aluno marca, repete sem erro e não troca o horário', async () => {
        await semearD(ids[0]);
        const marcar = (novoEm: number) => reporCredito(db('ana'), { alunoId: 'ana', desmarcacaoId: ids[0], origemEm: DE, novoEm });
        await marcar(PARA);
        await marcar(PARA);
        await assertFails(marcar(PARA + 7 * DIA));
        expect(await quantas('reposicoes')).toBe(1);
      });
    });

    describe('reposição (criar)', () => {
      const id = idAula('ana', DE);
      beforeEach(() => semearD(id));
      it('aluno marca em horário livre, a 24 h ou mais, fora dos fixos', async () => {
        await assertSucceeds(lote('ana', { id, d: null }));
      });
      it('exige desmarcação repoe do mesmo aluno com o mesmo id', async () => {
        await assertFails(setDoc(refR('ana', idAula('ana', DE, 2)), repo())); // sem desmarcação
        await trocarTipo(id, 'cancelada');
        await assertFails(setDoc(refR('ana', id), repo()));
        await trocarTipo(id, 'falta');
        await assertFails(setDoc(refR('ana', id), repo()));
        await trocarTipo(id, 'repoe');
        await assertSucceeds(lote('ana', { id, d: null }));
      });
      it('uma reposição por desmarcação: o id amarra e não há update', async () => {
        await assertSucceeds(lote('ana', { id, d: null }));
        await assertFails(updateDoc(refR('ana', id), { em: Timestamp.fromMillis(PARA + DIA) }));
        await assertFails(updateDoc(refR('coach', id), { em: Timestamp.fromMillis(PARA + DIA) }));
      });
      it('a desmarcação de outro aluno não vale', async () => {
        await semearD(idAula('bia', DE), { alunoId: 'bia' });
        await assertFails(setDoc(refR('ana', idAula('bia', DE)), repo()));
        await assertFails(setDoc(refR('ana', id), repo({ alunoId: 'bia' })));
      });
      it('recusa horário que não é livre, o fixo do aluno, segundos e menos de 24 h', async () => {
        await assertFails(setDoc(refR('ana', id), repo({}, PARA + H))); // 20:00 não é livre
        await assertFails(setDoc(refR('ana', id), repo({ em: Timestamp.fromMillis(PARA + 30_000) })));
        // livre, mas é o horário fixo do aluno
        await admin((a) => setDoc(doc(a, 'config', 'horarios'), { livres: [horario(PARA), horario(DE)], duracaoMin: 60 }));
        await assertFails(setDoc(refR('ana', id), repo({}, DE)));
        // livre, mas a menos de 24 h
        const perto = minuto(Date.now()) + 2 * H;
        await admin((a) => setDoc(doc(a, 'config', 'horarios'), { livres: [horario(perto)], duracaoMin: 60 }));
        await assertFails(setDoc(refR('ana', id), repo({}, perto)));
      });
      it('campos fechados, criadaEm do servidor e alunoId do dono', async () => {
        await assertFails(setDoc(refR('ana', id), repo({ extra: 1 })));
        await assertFails(setDoc(refR('ana', id), repo({ criadaEm: Timestamp.fromMillis(5) })));
        await assertFails(setDoc(refR('bia', id), repo()));
        await assertFails(setDoc(refR(undefined, id), repo()));
      });
      it('plano desativado e aluno não liberado são recusados', async () => {
        await semearD(idAula('bia', DE), { alunoId: 'bia' });
        await assertFails(setDoc(refR('bia', idAula('bia', DE)), repo({ alunoId: 'bia' })));
        await semearD(idAula('exp', DE), { alunoId: 'exp' });
        await assertFails(setDoc(refR('exp', idAula('exp', DE)), repo({ alunoId: 'exp' })));
      });
      it('coach cria sem livres nem 24 h, exige a desmarcação repoe e campos fechados', async () => {
        const perto = minuto(Date.now()) + 2 * H + 15 * 60000;
        await assertSucceeds(lote('coach', { id, d: null, r: repo({}, perto) }));
        await assertFails(setDoc(refR('coach', idAula('ana', DE, 2)), repo())); // sem desmarcação
        await admin((a) => deleteDoc(doc(a, 'reposicoes', id)));
        await assertFails(setDoc(refR('coach', id), repo({ extra: 1 })));
        await assertFails(setDoc(refR('coach', id), repo({ criadaEm: Timestamp.fromMillis(5) })));
      });
    });

    describe('reposição (ler e apagar)', () => {
      const id = idAula('ana', DE);
      beforeEach(async () => { await semearD(id); await semearR(id); });
      it('aluno lê só as dele; coach lê todas', async () => {
        await assertSucceeds(getDocs(query(collection(db('ana'), 'reposicoes'), where('alunoId', '==', 'ana'))));
        await assertFails(getDocs(query(collection(db('bia'), 'reposicoes'), where('alunoId', '==', 'ana'))));
        await assertFails(getDocs(collection(db('ana'), 'reposicoes')));
        await assertSucceeds(getDocs(collection(db('coach'), 'reposicoes')));
      });
      it('aluno cancela a de mais de 24 h; com menos de 24 h só o coach', async () => {
        await assertFails(deleteDoc(refR('ana', id))); // sem prova, como o app antigo
        await assertSucceeds(cancelar('ana', id));
        const perto = minuto(Date.now()) + 23 * H;
        await semearR(id, perto);
        await assertFails(cancelar('ana', id));
        await assertFails(deleteDoc(refR('bia', id)));
        await assertSucceeds(cancelar('coach', id));
      });
    });
  });
});

it('notas de volume exigem coach com segundo fator, inclusive para ler', async () => {
  const ref = doc(db('coach'), 'notasVolume/n');
  const dados = { alunoId: 'ana', texto: 'Reavaliar', recorte: 'M1 S2', em: serverTimestamp() };
  await assertSucceeds(setDoc(ref, dados));
  await assertSucceeds(getDoc(ref));
  for (const conta of [db('ana'), db('bia'), db(), contexto('coach', SEM_FATOR).firestore() as unknown as Firestore]) {
    const nota = doc(conta, 'notasVolume/n');
    await assertFails(getDoc(nota));
    await assertFails(setDoc(doc(conta, 'notasVolume/outra'), dados));
    await assertFails(deleteDoc(nota));
  }
  await assertFails(setDoc(doc(db('coach'), 'notasVolume/l'), { ...dados, texto: 'a'.repeat(501) }));
  await assertSucceeds(updateDoc(ref, { alunoId: 'bia' }));
  await assertFails(updateDoc(ref, { texto: 'outro' }));
  await assertSucceeds(deleteDoc(ref));
});
