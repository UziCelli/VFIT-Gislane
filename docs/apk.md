# APK do Força (Android)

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

## Como mandar para o aluno
1. Abra https://github.com/UziCelli/claude-cloud-celli/releases/tag/apk (logado no GitHub).
2. Clique em **forca.apk** para baixar.
3. Envie o arquivo pelo WhatsApp (ou WhatsApp Web) ao aluno, junto com o link **app.vfitcoachapp.com/instalar**.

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

Diagnóstico de 24/12/2026. **Causa ainda não confirmada** (falta o print do aluno). Não houve reprodução em aparelho ou emulador.

**Verificado no APK publicado** (Release `apk`, `forca.apk`, versionCode 4, build de 29/09/2026, run 36510955113, sha256 `ac48ac73611bf359cb603b4c662e194fde924937dc8dd130a07e41b96baeac5d`), por leitura do arquivo:

- Manifesto: `br.com.victorcelli.forca`, `app.vfitcoachapp.com`, fallback `customtabs`, `targetSdkVersion` 36 e `<queries>` de `VIEW https` (torna os navegadores visíveis no Android 11+).
- Assinatura igual à do `assetlinks.json` publicado.
- O texto `Please install Chrome Stable 72 or later.` existe nos recursos, mas **nenhum código o usa**. O código também não abre a Play Store.
- O único aviso sobre Chrome é `Please update to Chrome Stable 72 or later.`, um toast só para Chrome anterior ao 72.
- Escolha do navegador (Android Browser Helper 2.6.2): navegador compatível com TWA (o padrão tem preferência); senão, Custom Tabs ou outro navegador.

**Hipóteses, da mais à menos provável:**

1. O ícone que o aluno abre não é o APK, e sim o atalho criado pelo "Instalar app" do Chrome (WebAPK). Esse atalho tem a janela `<app> requer o seguinte app: Google Chrome — INSTALAR` ([código do Chromium](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/android/webapk/shell_apk/src/org/chromium/webapk/shell_apk/LaunchHostBrowserSelector.java)). Ela aparece quando o atalho não encontra o Chrome nem outro navegador: por exemplo, Chrome desativado ou ausente no perfil (Pasta Segura, perfil de trabalho).
2. É uma frase do nosso site: `/instalar` diz "Precisa do Google Chrome instalado" e "Instale pelo Chrome".
3. É tela do próprio Chrome (primeiro uso ou atualização), aberta pelo app.
4. O aluno tem outro APK, diferente do publicado hoje.

**Passos para o aluno** (não desinstalar nem apagar dados antes de confirmar a sincronização):

1. Mandar print da mensagem inteira, modelo do celular e versão do Android.
2. Em Configurações → Apps → Chrome: tocar em **Ativar**, se aparecer; atualizar; abrir o Chrome uma vez.
3. Ver se o ícone usado está na Pasta Segura ou no perfil de trabalho.
4. Enquanto isso, usar https://app.vfitcoachapp.com/ direto no Chrome.

**Falta testar:** o print acima; Android com Chrome ativado, desativado e ausente, com o APK e com o atalho.
