import { Asset } from "../types";
import { supabase } from "./supabase";

const MAX_DIMENSION = 1024;
const JPEG_QUALITY = 0.85;

const readFileAsBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64String = reader.result as string;
      resolve(base64String.split(",")[1]);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

const resizeImage = async (file: File): Promise<Asset | null> => {
  if (typeof createImageBitmap !== "function") return null;

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      MAX_DIMENSION / Math.max(bitmap.width, bitmap.height)
    );
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close?.();
      return null;
    }

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
    );
    if (!blob) return null;

    return {
      mimeType: "image/jpeg",
      data: await readFileAsBase64(new File([blob], "image.jpg", { type: "image/jpeg" }))
    };
  } catch {
    return null;
  }
};

/**
 * Converte File em Asset (Base64), redimensionando para caber em até 1024px
 * e comprimindo em JPEG para reduzir o payload enviado à Edge Function.
 */
export const fileToAsset = async (file: File): Promise<Asset> => {
  const resized = await resizeImage(file);
  if (resized) return resized;

  return {
    mimeType: file.type,
    data: await readFileAsBase64(file)
  };
};

/**
 * Proxy para Supabase Edge Function (Cloudflare Workers AI)
 */
export const generateTryOnImage = async (
  userImage: Asset,
  clothingImage: Asset,
  userPrompt?: string
): Promise<string> => {
  const { data: sessionData } = await supabase.auth.getSession();

  const response = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/tryon`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionData.session?.access_token}`
      },
      body: JSON.stringify({
        userImage: userImage.data,
        clothImage: clothingImage.data,
        prompt: userPrompt
      })
    }
  );

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || "Erro ao gerar imagem");
  }

  const data = await response.json();
  if (!data.image) {
    throw new Error("Nenhuma imagem foi gerada pela IA");
  }

  return data.image;
};
