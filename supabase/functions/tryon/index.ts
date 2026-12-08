import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const DEFAULT_PROMPT =
  "Virtual try-on: dress the person from image 0 in the garment from image 1. " +
  "Keep the person's face, identity, skin tone, body shape and pose exactly the same. " +
  "The garment must fit naturally with realistic drape, folds and lighting. " +
  "Keep the original background. Photorealistic, high quality, sharp. " +
  "Do not change the face. No text, no watermark.";

// Primary (free tier) then a higher quality Cloudflare-hosted fallback.
const MODELS = [
  "@cf/black-forest-labs/flux-2-klein-4b",
  "@cf/black-forest-labs/flux-2-klein-9b"
];

function sniffMime(base64: string): { mime: string; ext: string } {
  const head = base64.slice(0, 16);
  if (head.startsWith("/9j/")) return { mime: "image/jpeg", ext: "jpg" };
  if (head.startsWith("iVBORw0KGgo")) return { mime: "image/png", ext: "png" };
  if (head.startsWith("UklGR")) return { mime: "image/webp", ext: "webp" };
  return { mime: "image/jpeg", ext: "jpg" };
}

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.includes(",") ? base64.split(",")[1] : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function generateWithFlux(
  model: string,
  personImage: string,
  garmentImage: string,
  prompt: string,
  width: number,
  height: number
): Promise<string> {
  const accountId = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
  const apiToken = Deno.env.get("CLOUDFLARE_API_TOKEN");

  if (!accountId || !apiToken) {
    throw new Error(
      "Cloudflare não configurado (CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN)"
    );
  }

  const person = sniffMime(personImage);
  const garment = sniffMime(garmentImage);

  const form = new FormData();
  form.append("prompt", prompt);
  form.append("width", String(width));
  form.append("height", String(height));
  form.append(
    "input_image_0",
    new Blob([base64ToBytes(personImage)], { type: person.mime }),
    `person.${person.ext}`
  );
  form.append(
    "input_image_1",
    new Blob([base64ToBytes(garmentImage)], { type: garment.mime }),
    `garment.${garment.ext}`
  );

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${apiToken}` },
      body: form
    }
  );

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      payload?.errors?.[0]?.message ||
      `Cloudflare respondeu ${response.status}`;
    throw new Error(message);
  }

  const image = payload?.result?.image ?? payload?.image;
  if (!image) {
    throw new Error("Cloudflare não retornou imagem");
  }
  return image;
}

serve(async (req) => {
  const origin = req.headers.get("origin") || "*";

  const corsHeaders = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Credentials": "true"
  };

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: corsHeaders
    });
  }

  try {
    const { userImage, clothImage, prompt, width, height } = await req.json();

    if (!userImage || !clothImage) {
      return new Response(
        JSON.stringify({ error: "Imagens não fornecidas" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    const requestedWidth = Number(width) || 768;
    const requestedHeight = Number(height) || 1024;
    const safeWidth = Math.min(1920, Math.max(256, Math.round(requestedWidth)));
    const safeHeight = Math.min(1920, Math.max(256, Math.round(requestedHeight)));
    const finalPrompt = (prompt && String(prompt).trim()) || DEFAULT_PROMPT;

    let lastError: unknown = null;
    for (const model of MODELS) {
      try {
        const image = await generateWithFlux(
          model,
          userImage,
          clothImage,
          finalPrompt,
          safeWidth,
          safeHeight
        );
        return new Response(
          JSON.stringify({ image, model }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          }
        );
      } catch (error) {
        lastError = error;
        console.error(`Falha no modelo ${model}:`, error);
      }
    }

    throw lastError ?? new Error("Nenhum modelo conseguiu gerar a imagem");
  } catch (error) {
    console.error("Erro TryOn:", error);
    return new Response(
      JSON.stringify({
        error:
          error instanceof Error
            ? error.message
            : "Erro ao gerar try-on"
      }),
      {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      }
    );
  }
});
