# Configuração das marcas

## Fontes de verdade

Não há catálogo à parte.

- `.firebaserc`: id da marca → projeto Firebase. `default` repete o projeto de uma das marcas.
- `marcas/<id>/marca.json`: identidade e domínio. `id` é o nome da pasta.

## Validar

```bash
node tools/marcas.mjs
```

Confere: pasta ↔ `id` ↔ alias, `default`, projeto e domínio sem repetição, campos e arquivos da marca, cores iguais às do `tema.css` e `host` do `twa-manifest.json` da marca (quando existir). Opcionais: `pix`, `twa-manifest.json` e `avaliarGoogle` (ausente ou `""`); `apk` pode ser `""`. O `npm test` roda essa validação.

Não confere o conteúdo de imagens e componentes, nem nada fora do repositório (contas, DNS, segredos).

## Marca fictícia de exemplo

```bash
node tools/marcas.mjs exemplo "$(mktemp -d)/marca-exemplo"
```

Grava só numa pasta nova dentro do diretório temporário, com valores inventados. Não registra a marca, não copia dados e não acessa o Firebase. Os arquivos visuais ficam vazios: serve ao validador, não gera um app.

## Passos ainda manuais para uma marca nova

- Criar `marcas/<id>/` (configuração, tema, logo, ícones, imagens) e o alias no `.firebaserc`.
- Criar `.env.<id>` e os scripts `dev`, `build` e `icones` no `package.json`.
- Preparar o projeto Firebase e o domínio, e cadastrar segredos nos provedores.
- Incluir a marca em cada consumidor abaixo.
- Se tiver APK, revisar o `twa-manifest.json` e o `assetlinks.json`.

## Consumidores a migrar depois

Ainda repetem id, projeto ou domínio por conta própria (ou assumem `vfit`). Já migrado: `tools/dev-emuladores.mjs` (app local com emuladores).

| Consumidor | Risco ao migrar (revisão Astra antes) |
|---|---|
| Mapa projeto → marca em `tools/{avisos-pagamento,backup,erros,fatores-implemento,limpeza-lgpd,mfa,vigia}.mjs` | alto: rodam em workflow com credencial; mexem em dados, contas ou avisos |
| Projeto fixo em `tools/{alterar-email,aluno-exemplo,importar-meso}.mjs` | alto: gravam em contas ou dados |
| `tools/conector-appcheck-check.mjs`, `conector/`, `push/` | alto: conector, autorização e publicação |
| `.github/workflows/`, `package.json`, `.env.*` | alto: build, publicação e segredos |
| `vite.config.ts`, `vitest.rules.config.ts`, `tsconfig.json` | médio: mudam o build ou os tipos |
| Histórico por marca (`src/lib/atualizacoes.ts`, `src/data/atualizacoes.ts`) | médio: muda o app |
| `twa/`, `marcas/<id>/twa-manifest.json` | alto: APK instalado |
| `e2e/`, guarda de identidade em `src/lib/marca.test.ts` | médio: porteiros do CI |

Cada migração vai em entrega própria, com compatibilidade comprovada.
