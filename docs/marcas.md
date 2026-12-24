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

Ainda repetem id, projeto ou domínio por conta própria (ou assumem `vfit`):

| Categoria | Onde procurar |
|---|---|
| Build e tipos | `vite.config.ts`, `vitest.rules.config.ts`, `tsconfig.json`, `package.json`, `.env.*` |
| App | filtro por marca do histórico (`src/lib/atualizacoes.ts`, `src/data/atualizacoes.ts`) |
| Conector e push | `conector/wrangler.toml`, `conector/src/firestore.ts`, `push/` |
| Publicação e rotinas | `.github/workflows/` |
| Ferramentas e testes | `tools/`, `e2e/`, guarda de identidade em `src/lib/marca.test.ts` |
| Android | `twa/`, `marcas/<id>/twa-manifest.json` |

Cada migração vai em entrega própria, com compatibilidade comprovada.
