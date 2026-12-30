# VFITCOACH e Gislane | Plataforma de treino

Aplicativo web de prescrição e acompanhamento de treinos para personal trainers e seus alunos. VFITCOACH e Gislane compartilham a mesma base de código e mantêm suas identidades visuais.

## O que o app faz

- **Coach:** organiza alunos, prescreve mesociclos e exercícios, configura métodos de treinamento, acompanha registros e administra o acesso.
- **Aluno:** consulta a prescrição, registra séries, cargas e repetições e acompanha sua evolução.
- **Treino na academia:** interface pensada para uso no celular, com recursos de funcionamento offline. A disponibilidade dos dados depende do que já foi carregado e a sincronização exige conexão; não confunda um registro local com uma confirmação remota.

## Acesso

O aplicativo é uma PWA (aplicação web instalável). Não é necessário baixar APK.

- **Android:** abrir o link da marca no Chrome e usar a opção de instalar ou adicionar à tela inicial, quando disponível.
- **iPhone:** abrir no Safari e usar Compartilhar → Adicionar à Tela de Início.
- **Computador:** acessar pelo navegador.

## Desenvolvimento e lançamento

A `main` representa a base de publicação; a candidata reúne as alterações do próximo lançamento sem ativá-las automaticamente em produção. Funcionalidades experimentais podem depender de chaves de ativação e validações adicionais. A situação atual, com referências de commits e entregas, está em [estado do trabalho](docs/estado-sessao.md).

A integração ocorre após revisão e verificações obrigatórias, conforme [AGENTS.md](AGENTS.md). Consulte o [histórico no aplicativo](src/data/atualizacoes.ts) para os avisos de produto por público e marca.

## Tecnologia

React, TypeScript e Vite no front-end; Firebase para autenticação, dados e hospedagem. O código e os recursos compartilhados atendem às duas marcas. Veja [arquitetura](ARCHITETURE.md) para os detalhes.

## Para desenvolvedores

```bash
npm ci
npm run dev             # ambiente local VFIT
npm run dev:gislane     # ambiente local Gislane
npm run typecheck
npm test                # testes unitários
npm run emuladores      # serviços de teste locais
npm run dev:emuladores  # app com emuladores e dados fictícios
npm run test:rules      # regras do Firestore (Java e emulador)
npm run test:e2e        # fluxos de navegador
npm run build
npm run build:gislane
```

Para trabalhar com dados fictícios e sem afetar contas reais, consulte o [guia de emuladores](docs/emuladores-demo.md).

## Documentação

| Assunto | Referência |
|---|---|
| Início e mapa da documentação | [docs/README.md](docs/README.md) |
| Engenharia e arquitetura | [ARCHITETURE.md](ARCHITETURE.md) |
| Interface e acessibilidade | [DESIGN_STYLE.md](DESIGN_STYLE.md) |
| Princípios de UX | [UX_DESIGN_PRINCIPLES.md](docs/UX_DESIGN_PRINCIPLES.md) |
| Estilo de código | [CODE_STYLE.md](CODE_STYLE.md) |
| Regras dos agentes | [AGENTS.md](AGENTS.md) |
| Fórmulas de treino | [docs/logica-planilha.md](docs/logica-planilha.md) |
| Segurança e relato responsável | [SECURITY.md](SECURITY.md) |

O repositório é público. Não inclua credenciais, dados reais de alunos ou procedimentos operacionais confidenciais em arquivos, issues, PRs ou comentários.

## Direitos de uso
Este repositório é público para consulta, mas **não tem licença de código aberto**. A visibilidade pública não autoriza republicar, redistribuir ou comercializar o código original do projeto, nem obras derivadas dele, sem autorização por escrito dos titulares. Texto completo: [`LICENSE.md`](LICENSE.md).

- Continuam valendo a visualização e o fork dentro do GitHub, nos termos da plataforma ([Termos de Serviço do GitHub, seção D.5](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#5-license-grant-to-other-users)), e os usos permitidos em lei (por exemplo, Lei 9.610/1998, art. 46, e Lei 9.609/1998, art. 6º).
- Bibliotecas, fontes e demais componentes de terceiros seguem as próprias licenças e avisos ([inventário](docs/security/IP_AND_LICENSING.md)).
