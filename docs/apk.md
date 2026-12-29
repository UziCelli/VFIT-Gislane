# APK do Força (Android)

> **Não distribuir (#565).** O app é usado pelo link, no navegador; o atalho na tela inicial é opcional. Telas e textos não citam o APK.
> Workflow, chave de assinatura, `assetlinks.json` e Releases ficam preservados para quem já instalou.

## O que o workflow faz
1. Cria o keystore de assinatura na primeira vez (fica guardado, criptografado, no repositório).
2. Empacota o site como app Android (TWA) e assina com esse keystore.
3. Publica o APK como um "release" do GitHub chamado `apk`.
4. Manda o site publicar de novo, para levar junto o link de confiança do app.

## Como gerar
1. No GitHub, aba **Actions**.
2. Escolha **Gerar APK** na lista à esquerda.
3. Clique em **Run workflow** → **Run workflow**.
4. Espere terminar (uns 10 a 20 minutos). O APK fica em **Releases → apk**.

## O que mandar para o aluno
Só o link do app (ou o QR Code de cadastro). Quem já instalou o APK continua usando; não precisa reinstalar.

## Segredo importante
- A senha `APK_SENHA` protege o keystore. Sem ela, não dá para gerar uma
  atualização do mesmo app — os celulares que já instalaram o APK antigo
  não aceitariam um APK novo assinado com outra chave.
- Guarde essa senha em local seguro. Não precisa trocar o APK sempre: se
  perder a senha, é possível gerar um app novo, mas os alunos precisam
  reinstalar.

## Atualizações do app
- O conteúdo (telas, textos, cálculos) atualiza sozinho, sem precisar
  gerar um APK novo — o app é uma "casca" que abre o site.
- Só gere um APK novo se quiser mudar o nome ou o ícone que aparecem
  no celular (o app não passa por loja nenhuma).

## Testar sem ter Android
GitHub → **Actions → Testar APK no Android → Run workflow**. Um celular Android virtual instala o APK da Release, abre o app e salva prints em `docs/android/` (sem barra de endereço = tudo certo). Exemplo: `docs/android/apk-login.png`.

## Aluno diz que o app pede para instalar o Chrome (#565)

Atualizado em 24/12/2026 com o print e o reteste do aluno.

**O que se sabe**

- Antes do site abrir, aparece uma janela do Android: `VFITCOACH — Treino requer o seguinte app: Chrome`, com **FECHAR** e **INSTALAR**.
- Colar o endereço direto no navegador funcionou.
- Os textos são os da janela do **WebAPK** (app que o navegador cria no "Instalar app"): [código da janela](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/android/webapk/shell_apk/src/org/chromium/webapk/shell_apk/InstallHostBrowserDialog.java) e [tradução pt-BR](https://chromium.googlesource.com/chromium/src/+/729256daceae2903dc3ef2fe9e6b3131969fe25b%5E%21/).

**WebAPK e nosso APK não são a mesma coisa**

| | WebAPK (criado pelo navegador) | APK Bubblewrap (`forca.apk`) |
|---|---|---|
| Como chega | "Instalar app" no navegador | Arquivo enviado pelo coach |
| Nome do app | `VFITCOACH — Treino` (`name` do manifesto do site) | `VFITCOACH` |
| Pacote | começa com `org.chromium.webapk.` quando criado pelo Chrome | `br.com.victorcelli.forca` |
| Essa janela | tem | não tem |

O nome na janela coincide com o do manifesto do site, não com o do APK. **A janela vem muito provavelmente de um WebAPK.** Falta confirmar o pacote no aparelho.

**Ainda não se sabe por que o WebAPK não achou o Chrome.** No código atual do Chromium, a janela aparece quando o Chrome está ausente ou desativado e nenhum navegador padrão é encontrado. Possibilidades, sem ordem comprovada: Chrome desativado; o ícone está em outro perfil (Pasta Segura, perfil de trabalho); o endereço foi aberto em outro navegador; versão antiga do atalho, com comportamento diferente.

**Verificado no APK publicado** (Release `apk`, versionCode 4, run 36510955113, sha256 `ac48ac73611bf359cb603b4c662e194fde924937dc8dd130a07e41b96baeac5d`), só por leitura do arquivo: o texto `Please install Chrome Stable 72 or later.` existe nos recursos, mas nenhum código o usa; o único aviso é um toast de atualização para Chrome anterior ao 72; a assinatura confere com o `assetlinks.json`.

**Inspecionar a origem** (só olhar; não desinstalar, não limpar dados)

1. Na janela, tocar em **FECHAR**.
2. Segurar o ícone → **Informações do app**. Anotar nome, versão, "instalado por" (se aparecer) e se está na Pasta Segura ou no perfil de trabalho. Mandar print.
3. No Chrome, abrir `chrome://webapks`. Se o VFITCOACH estiver na lista, é WebAPK: mandar print do nome e do pacote. Lista vazia não prova que é o APK (o atalho pode ter sido criado por outro navegador).
4. Dizer em qual navegador o endereço funcionou.

**Teste seguro**

1. Configurações → Apps → Chrome: anotar se está ativado e a versão. Se estiver desativado, ativar e abrir uma vez.
2. Abrir o mesmo ícone de novo e anotar se a janela volta.

Não é preciso reinstalar nada para esse teste. Não apagar dados do navegador nem do app: registros ainda não sincronizados ficam guardados no navegador que o app usa, e outro navegador não os mostra. Para treinar enquanto isso, usar o endereço no navegador que funcionou.
