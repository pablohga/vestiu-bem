# Try-on migrado para Cloudflare Workers AI (2026-12-08)

## O que foi feito
- `supabase/functions/tryon/index.ts` reescrita: saiu Vertex AI `gemini-1.0-pro-vision` (pago e incapaz de gerar imagem), entrou **Cloudflare Workers AI**:
  - principal: `@cf/black-forest-labs/flux-2-klein-4b` (multi-referência, grátis no free tier);
  - fallback: `@cf/black-forest-labs/flux-2-klein-9b`.
  - Recebe `{ userImage, clothImage, prompt?, width?, height? }` (base64) e devolve `{ image, model }`.
  - Default 768x1024; prompt padrão de try-on em inglês preservando rosto/pose/fundo.
- `services/gemini.ts`: `generateTryOnImage` agora lê `data.image`; `fileToAsset` redimensiona para máx. 1024px e comprime em JPEG 0.85 (payload menor p/ Edge Function).
- Secrets Supabase criados: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` (reaproveitados do `.env` do `music-infantil-claude`).
- Deploy: `supabase functions deploy tryon` no projeto `wcxogkjgknadbcejqioj` (VestiuBem).
- Teste end-to-end via URL da função com anon key: HTTP 200 em ~7s, imagem 768x1024 gerada pelo klein-4b, roupa aplicada de forma realista.
- `npm run build` OK.

## Decisões e por quê
- Free tier Cloudflare = 10.000 Neurons/dia (reset 00:00 UTC). Klein-4b custa ~150 Neurons/img @1024² → ~60 try-ons/dia grátis.
- `flux-1-schnell` (usado no music-infantil-claude) NÃO serve: é só texto→imagem, não aceita 2 imagens de referência.
- Fallback pago `pruna/p-image-try-on` via Cloudflare ($0.015/img) foi testado e retornou **402 insufficient unified billing credits**; por isso ficou de fora.
- Inputs do klein aceitam 768x1024 na prática (docs dizem <512x512, mas o teste passou).

## Arquivos tocados
- `supabase/functions/tryon/index.ts`
- `services/gemini.ts`
- `MEMORY.md`

## Em aberto / próximos passos
- Monitorar consumo de Neurons no dashboard Cloudflare; se estourar, ativar Workers Paid ($0.011/1k Neurons) ou AI Gateway credits para o Pruna.
- Erros de `tsc --noEmit` pré-existentes e não relacionados: `services/auth.ts` (`updateClothingItem`) e tipos Deno na function.
- Credenciais Google/Vertex antigas continuam nos secrets (inofensivas; podem ser removidas).
