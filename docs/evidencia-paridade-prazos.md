# Evidência: prazos por ciclo desligados = main (#555)

27/12/2026, sobre a main com o portão do Worker (#573). **Resultado:** com os vídeos atuais **ligados**, o app das duas marcas e o Worker gerados pela candidata são iguais aos da main, byte a byte. Juntar esta entrega **não publica o Worker**.

- **Main:** `56ea4a0519935cd65fccf4d85be6a6e2103529b7`
- **Candidata:** `71111bd27ac571ae6e22eaf481f9656085837d3b`. O commit deste documento só acrescenta documentação.

## Configuração efetiva
- Os builds leem `.env.production` (VFIT) e `.env.gislane` (Gislane), iguais nos dois commits. Nenhuma variável `VITE_*` vinha do ambiente; os passos de build do `deploy.yml` também não definem nenhuma.
- Nas duas marcas: `VITE_VIDEOS_PRIVADOS=1` (vídeos ligados) e `VITE_ORIENTACAO_POR_CICLO` ausente (novidade desligada). Worker: `VIDEOS="1"`, sem nada da novidade.
- Node 22.24.0, Vite 8.4.0, mesmo `node_modules` nos dois lados.

## App (88 arquivos por marca)
SHA-256 da lista ordenada `sha256 + caminho` de todos os arquivos:

| Build | VFIT | Gislane |
|---|---|---|
| Main | `7956f06cf34d6b02d47e7272ad4b8be323f530db2d0c611822598d6d0cc38237` | `d032dd45304fed107a1a808668cf9c66b992899c73a82be27617a48d3a5dd994` |
| **Candidata, desligada** | `7956f06cf34d6b02d47e7272ad4b8be323f530db2d0c611822598d6d0cc38237` | `d032dd45304fed107a1a808668cf9c66b992899c73a82be27617a48d3a5dd994` |
| Controle: candidata com a novidade ligada | `69c6eb60a956ce1670cadde0bc135ab9f78787ef24cada9afc682d398765f60b` | `fd97e70ab2dfd6920950f626da989f20b59228655ba5f732ef367fd27d23950a` |
| Controle: main com os vídeos desligados | `84ac5eeabc05862d24a8b58428e28544e8d273d02382750ea74b6d3e02e5c219` | `683fe2e3b5b4a14b66f1ffc6bd9fc13d88af3f4a02cb95c9df1eefa448b5d875` |

`diff -r` entre main e candidata: vazio. Em cada controle, 62 dos 88 arquivos mudam: a comparação enxerga tanto a novidade quanto os vídeos atuais. As rotas `/midia/iniciar`, `parte`, `concluir`, `link` e `apagar` estão nos dois builds desligados.

## Worker
Empacotado como no `push.yml` (wrangler 4.161.0 do lockfile do conector), em `--dry-run`: sem login e sem publicar.

| | SHA-256 de `index.js` |
|---|---|
| Main | `761c0afab3cee6b7ac789c257c0859915c243c6628eda935f058ab106ee551d8` |
| Candidata | `761c0afab3cee6b7ac789c257c0859915c243c6628eda935f058ab106ee551d8` |

É um Worker só para as duas marcas.

## Portão do Worker
Soma de tudo o que o portão compara (`push-recibo.sh entradas`): `1461c2259ab0b6d1bf757aad2be084361839f2d12aaf26a864fbc6dd69de493d` nos **dois** commits. Decisão do script real, sem rede e com histórico de publicação **fictício**:

| Caso | Decisão |
|---|---|
| **Esta entrega** | nada a publicar |
| Só um arquivo do app muda | nada a publicar |
| Um arquivo de `push/` muda | publicar |
| Sem recibo da publicação anterior | para com erro |
| Dependência do Worker fora da lista muda (sintético) | nada a publicar: **é o que a ativação precisa impedir** |

O último caso não existe hoje: os 12 arquivos que o Worker alcança estão em `push/src`. A exigência está no [rascunho de ativação](rascunho-ativacao-videos.md#portão-do-worker-na-ativação). O histórico real de publicações não foi consultado.

## Regras e publicação (SHA-256, igual nos dois commits)
| Arquivo | SHA-256 |
|---|---|
| `firestore.rules` | `3a420299b8499a42334eb6b8bd09c9c58154b6c35a64105ecceb17c09860901a` |
| `firestore.indexes.json` | `6742255415c36daf631b52f233039190af819205cc41fa58d07dd7d9e180c2b9` |
| `firebase.json` | `b5e2de87c1c5699fe9a472b380c1465d9c0c3f8d3c463166507d4257b620a2c4` |
| `push/wrangler.toml` | `79b5a0ac3b7cf5c9040124ce4b7ca2b42c7db62508940b77384629a39b4b1f10` |
| `.env.production` | `1620b35712d6faa2fb7b08295ec90e6400d4b36a5269b39e446bd44e0fd74135` |
| `.env.gislane` | `1534fd291de8ad7be89f8901b91f790aa47c3e8d8db4cc14b18eb9df013d4c93` |
| `package-lock.json` | `32f4c0e86b5e0f125f2ec1b001e7e868955fcef8cc99155021abee01e420bb39` |
| `conector/package-lock.json` | `babeb582086bd6d676fb95b3661e828d38124b00464f21f93a6c5132309f4637` |
| `.github/workflows/push.yml` | `03862b47cbba74f8b483e3df9b13c75624b74a0beb77c90d994cc402d72fcb56` |

Pastas `.github`, `marcas`, `public`, `tools` e `conector`: mesma árvore do Git nos dois commits. O conector não importa nenhum arquivo alterado.

## O que a igualdade cobre
O navegador e o Worker executam exatamente o mesmo código da main, com as mesmas regras. Para a mesma entrada, o caminho no código é o mesmo. Um teste A/B compararia cada arquivo com uma cópia dele, por isso não foi feito.

| Cenário atual | Onde é decidido | Igualdade |
|---|---|---|
| Ciclos vizinhos com o mesmo exercício (hoje a orientação aparece nos dois) | App | Build |
| Registro antigo e orientação sem vínculo (hoje a data conta como resposta) | App | Build |
| Gravação direta no Firestore: "pronto", respondida, marcações, visto | App e regras | Build e `firestore.rules` |
| Gravar, enviar, retomar e tentar de novo | App e Worker | Build e pacote |
| Situação do envio e fila do coach | App | Build |
| Tocar, link e trechos | App e Worker | Build e pacote |
| Cancelar, apagar, limpeza e cota | App, Worker e regras | Os três |

A igualdade mantém também os defeitos que a main já tiver. Ela não diz que o comportamento atual está certo, só que não muda.

## O que não cobre
- **Data da versão:** cada build grava a própria data. Aqui ela foi fixada nos dois lados; numa publicação real, muda como em qualquer outra.
- **Main diferente:** a prova vale para os commits acima. Se a main mudar, repetir.
- **App:** juntar qualquer PR publica o app de novo, com a data nova. O conteúdo fica o mesmo.
- **Serviços externos e aparelhos:** Firestore, Cloudflare, App Check e celulares reais não foram exercitados.
- **CI e e2e:** não rodaram nesta PR em rascunho.
- **A novidade ligada:** ver [rascunho de ativação](rascunho-ativacao-videos.md).

## Como repetir
Na raiz do repositório, com `npm ci` e `npm ci --prefix conector` feitos. Um build por pasta de cada vez (o Vite trava dois na mesma pasta).

```bash
R=$PWD; T=$(mktemp -d)
echo 'const D=Date; globalThis.Date=class extends D{constructor(...a){a.length?super(...a):super(1798300000000)}};' > $T/relogio.mjs
for x in main:56ea4a0519935cd65fccf4d85be6a6e2103529b7 pr:71111bd27ac571ae6e22eaf481f9656085837d3b; do
  n=${x%%:*}; mkdir $T/$n; git archive ${x#*:} | tar xf - -C $T/$n; ln -s $R/node_modules $T/$n/node_modules; ln -s $R/conector/node_modules $T/$n/conector/node_modules
  for modo in production gislane; do
    (cd $T/$n && NODE_OPTIONS="--import $T/relogio.mjs" npx vite build --mode $modo --outDir $T/saida/$n-$modo)
    (cd $T/saida/$n-$modo && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum) > $T/$n-$modo.txt
  done
  .github/scripts/push-recibo.sh entradas ${x#*:}
  (cd $T/$n/push && ../conector/node_modules/.bin/wrangler deploy --dry-run --outdir $T/worker-$n)
done
sha256sum $T/*.txt $T/worker-*/index.js
diff -r $T/saida/main-production $T/saida/pr-production && diff -r $T/saida/main-gislane $T/saida/pr-gislane && echo IGUAIS
```

Controles: o mesmo build com `VITE_ORIENTACAO_POR_CICLO=1` na candidata e com `VITE_VIDEOS_PRIVADOS=0` na main.
