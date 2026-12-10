# VestiuBem — Android WebView

App Android que empacota o site oficial **https://www.vestiubem.com** em um WebView
nativo, com tela offline, pull-to-refresh, upload de fotos (galeria/câmera) e
salvamento das imagens geradas em `Pictures/VestiuBem`.

## Requisitos

- JDK 17 (este projeto foi compilado com Temurin 17)
- Android SDK com `platforms;android-36` e `build-tools;35.0.0` (ou superior)
- Variável `JAVA_HOME` apontando para o JDK 17

`local.properties` deve conter o caminho do SDK:

```properties
sdk.dir=C:/Users/<usuario>/AppData/Local/Android/Sdk
```

## Build

```bash
# APK de release assinado
./gradlew :app:assembleRelease

# App Bundle (AAB) para a Play Store
./gradlew :app:bundleRelease

# APK de debug (applicationId br.com.vestiubem.debug, pode coexistir com o app antigo)
./gradlew :app:assembleDebug
```

Saídas:

- `app/build/outputs/apk/release/app-release.apk`
- `app/build/outputs/bundle/release/app-release.aab`
- `app/build/outputs/apk/debug/app-debug.apk`

## Assinatura

A configuração de assinatura lê o arquivo `keystore.properties` na raiz de
`webview/` (ignorado pelo Git):

```properties
storeFile=keystore/release.jks
storePassword=********
keyAlias=vestiubem
keyPassword=********
```

O keystore fica em `webview/keystore/release.jks` (também ignorado).
**Guarde o keystore e as senhas.** Sem eles não é possível publicar atualizações
do app na Play Store.

Para gerar um novo keystore:

```bash
keytool -genkeypair -v -keystore keystore/release.jks -alias vestiubem \
  -keyalg RSA -keysize 4096 -validity 10000 -storetype PKCS12
```

Se `keystore.properties` não existir, o release compila **sem assinatura**
(útil apenas para checagem; não serve para publicar).

## Configuração

- URL carregada: `BASE_URL` em `app/build.gradle.kts`
  (`https://www.vestiubem.com/`).
- Política de privacidade: `PRIVACY_URL` em `app/build.gradle.kts`
  (`https://www.vestiubem.com/privacy`).
- Hosts abertos dentro do app: `www.vestiubem.com`, `vestiubem.com`,
  `vestiu-bem.vercel.app`. Qualquer outro link HTTP(S) abre no navegador.
- Versão: altere `versionCode` (inteiro crescente) e `versionName` em
  `app/build.gradle.kts` antes de cada envio à Play Store.

## Ícones

- Fonte: `icon-src/logo-512.png`.
- Launcher (adaptativo): `app/src/main/res/drawable-xxxhdpi/ic_launcher_foreground.png`
  com fundo branco. Usa apenas o emblema (telefone + vestido), pois o texto
  ficaria ilegível no tamanho do ícone; o nome "VestiuBem" aparece abaixo do
  ícone no launcher.
- Splash: `app/src/main/res/drawable-xxxhdpi/ic_splash_logo.png`.
- Ícone do Play Console: `play-store-icon-512.png` (512×512, marca completa
  com o texto).
- Pré-visualizações: `icon-src/preview-launcher-*.png` e
  `icon-src/preview-splash.png`.

## Comportamento

- Upload de imagem: usa galeria e câmera (FileProvider), com permissão de
  câmera solicitada em tempo de execução.
- Download de imagem gerada (`data:image/...` ou `blob:`) salva em
  `Pictures/VestiuBem` via MediaStore (Android 10+) ou mídia padrão (Android 8–9).
- Links externos (mailto, WhatsApp, etc.) abrem fora do app.
- Back do sistema volta no histórico do WebView; se não houver histórico, sai.
- Menu: Recarregar, Compartilhar, Política de Privacidade.

## Checklist de publicação (Play Store)

- [ ] `versionCode` maior que o da versão anterior publicada
- [ ] `targetSdk` atualizado conforme exigência atual do Google Play
- [ ] AAB assinado com o keystore de release (`bundleRelease`)
- [ ] Política de privacidade pública em `https://www.vestiubem.com/privacy`
- [ ] Preenchimento do formulário de **Data safety** no Play Console
- [ ] Screenshots (telefone), ícone 512×512 e feature graphic 1024×500
- [ ] Classificação de conteúdo e declarações de anúncios
- [ ] Conta de teste do app (admin) para revisão, se exigido

> Observação: o Google Play exige que apps WebView tenham funcionalidade real e
> cumpram as políticas de conteúdo. Este app serve o site oficial da marca.

## Solução de problemas

- **`Unsupported class file major version`**: use JDK 17
  (`JAVA_HOME=/c/Users/<usuario>/.jdks/temurin-17`).
- **SDK não encontrado**: confira `local.properties` / `ANDROID_HOME`.
- **Conflito de assinatura ao instalar**: o app usa o mesmo `applicationId` do
  app antigo (`br.com.vestiubem`). Desinstale a versão antiga antes de instalar
  a nova. Para testar lado a lado, use o APK de debug (`.debug`).
