import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { getApiKeys } from '@/lib/apiKeys';
import { requireAdmin } from '@/lib/requireAdmin';

async function findBestWebImage(query: string): Promise<string | null> {
  if (!query || query.length < 2) return null;

  const serpKey = process.env.SERPAPI_KEY;
  if (serpKey) {
    try {
      const serpRes = await fetch(
        `https://serpapi.com/search.json?engine=google_images&q=${encodeURIComponent(
          `${query} product packshot`
        )}&gl=in&num=4&api_key=${encodeURIComponent(serpKey)}`
      );
      if (serpRes.ok) {
        const serpData = await serpRes.json();
        const hit = (serpData.images_results || []).find((i: { original?: string }) =>
          i.original?.startsWith('https://')
        );
        if (hit?.original) return hit.original;
      }
    } catch {
      // Continue
    }
  }

  try {
    const offRes = await fetch(
      `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
        query
      )}&search_simple=1&action=process&json=1&page_size=5`
    );
    if (offRes.ok) {
      const offData = await offRes.json();
      for (const p of offData.products || []) {
        const img = p.image_front_url || p.image_url;
        if (img && img.startsWith('https://')) return img;
      }
    }
  } catch {
    // Continue
  }

  try {
    const obfRes = await fetch(
      `https://world.openbeautyfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
        query
      )}&search_simple=1&action=process&json=1&page_size=5`
    );
    if (obfRes.ok) {
      const obfData = await obfRes.json();
      for (const p of obfData.products || []) {
        const img = p.image_front_url || p.image_url;
        if (img && img.startsWith('https://')) return img;
      }
    }
  } catch {
    // Continue
  }

  return null;
}

async function generateWithGemini(
  sampleBuffer: Buffer,
  sampleMime: string,
  productName: string
): Promise<{ buffer: Buffer | null; error?: string }> {
  const geminiKeys = getApiKeys('GEMINI_API_KEYS', 'GEMINI_API_KEY');
  if (geminiKeys.length === 0) {
    return { buffer: null, error: 'GEMINI_API_KEY is not configured on the server.' };
  }

  const prompt = `Extract ONLY the main retail product (${
    productName || 'the packaged grocery or personal care item'
  }) from this photo. Completely erase any hands, fingers, desk, table, and background clutter. Render a crisp, high-resolution, studio-lit e-commerce 3D packshot of this exact product standing upright at a slight 3/4 angle on a pure white background with a soft natural contact shadow underneath, keeping every label, logo, and text sharp and accurate.`;

  const models = ['gemini-2.5-flash-image'];
  let lastError = 'Gemini could not generate a studio image.';

  for (const geminiKey of geminiKeys) {
    for (const model of models) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
            geminiKey
          )}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: prompt },
                    {
                      inlineData: {
                        mimeType: sampleMime,
                        data: sampleBuffer.toString('base64'),
                      },
                    },
                  ],
                },
              ],
              generationConfig: {
                responseModalities: ['IMAGE', 'TEXT'],
              },
            }),
          }
        );

        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          const msg = errData?.error?.message || `HTTP ${res.status}`;
          if (res.status === 429) {
            lastError = 'All Gemini API keys hit quota (429).';
            break; // Rotate to next Gemini key
          }
          lastError = `${model}: ${msg}`;
          continue;
        }

        const data = await res.json();
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const imgPart = parts.find(
          (p: { inlineData?: { data?: string } }) => p.inlineData?.data
        );
        if (imgPart?.inlineData?.data) {
          return { buffer: Buffer.from(imgPart.inlineData.data, 'base64') };
        }
      } catch (err: unknown) {
        lastError = err instanceof Error ? err.message : 'Gemini request failed.';
      }
    }
  }

  return { buffer: null, error: lastError };
}

async function removeBgWithHuggingFace(sampleBuffer: Buffer): Promise<Buffer | null> {
  const hfTokens = getApiKeys('HF_TOKENS', 'HF_TOKEN');
  for (const hfToken of hfTokens) {
    try {
      const res = await fetch(
        'https://router.huggingface.co/hf-inference/models/briaai/RMBG-1.4',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${hfToken}`,
            'Content-Type': 'application/octet-stream',
          },
          body: new Uint8Array(sampleBuffer),
        }
      );
      if (res.ok) return Buffer.from(await res.arrayBuffer());
    } catch {
      // Try next HF token
    }
  }
  return null;
}

async function removeBgWithRemoveBg(sampleBuffer: Buffer): Promise<Buffer | null> {
  const keys = getApiKeys('REMOVEBG_API_KEYS', 'REMOVEBG_API_KEY');
  for (const key of keys) {
    try {
      const fd = new FormData();
      fd.append('image_file', new Blob([new Uint8Array(sampleBuffer)]), 'product.jpg');
      fd.append('size', 'auto');
      fd.append('bg_color', 'ffffff');
      const res = await fetch('https://api.remove.bg/v1.0/removebg', {
        method: 'POST',
        headers: { 'X-Api-Key': key },
        body: fd,
      });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
    } catch {
      // Try next Remove.bg key
    }
  }
  return null;
}

async function generateWithOpenAI(
  sampleBuffer: Buffer,
  sampleMime: string,
  productName: string
): Promise<{ buffer: Buffer | null; error?: string }> {
  const keys = getApiKeys('OPENAI_API_KEYS', 'OPENAI_API_KEY');
  if (keys.length === 0) return { buffer: null };

  const prompt = `Remove the background, hands, and desk completely from this photo of "${
    productName || 'the retail product'
  }". Isolate only the main product, place it upright at a clean studio e-commerce angle on a pure white background (#FFFFFF) with soft commercial studio lighting and a subtle contact shadow.`;

  let lastError = 'OpenAI image edit failed.';
  for (const key of keys) {
    try {
      const fd = new FormData();
      fd.append('model', 'gpt-image-1');
      fd.append('image', new Blob([new Uint8Array(sampleBuffer)], { type: sampleMime }), 'product.png');
      fd.append('prompt', prompt);
      fd.append('size', '1024x1024');

      const res = await fetch('https://api.openai.com/v1/images/edits', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}` },
        body: fd,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => null);
        lastError = err?.error?.message || `OpenAI HTTP ${res.status}`;
        continue;
      }

      const data = await res.json();
      const b64 = data?.data?.[0]?.b64_json;
      if (b64) return { buffer: Buffer.from(b64, 'base64') };
    } catch (e: unknown) {
      lastError = e instanceof Error ? e.message : 'OpenAI request failed.';
    }
  }
  return { buffer: null, error: lastError };
}

async function removeBgWithClipDrop(sampleBuffer: Buffer): Promise<Buffer | null> {
  const keys = getApiKeys('CLIPDROP_API_KEYS', 'CLIPDROP_API_KEY');
  for (const key of keys) {
    try {
      const fd = new FormData();
      fd.append('image_file', new Blob([new Uint8Array(sampleBuffer)]), 'product.jpg');
      const res = await fetch('https://clipdrop-api.co/remove-background/v1', {
        method: 'POST',
        headers: { 'x-api-key': key },
        body: fd,
      });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
    } catch {
      // Try next ClipDrop key
    }
  }
  return null;
}

export async function POST(req: Request) {
  const adminCheck = await requireAdmin(req);
  if (adminCheck instanceof NextResponse) return adminCheck;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const name = String(formData.get('name') || '').trim();
  const barcode = String(formData.get('barcode') || 'product').trim();
  const mode = String(formData.get('mode') || 'auto').trim();

  if (!file) {
    return NextResponse.json({ error: 'No sample image provided.' }, { status: 400 });
  }

  const safeSlug = barcode.replace(/[^a-zA-Z0-9_-]/g, '') || 'product';

  // Delegate studio generation to the segregated Backend Worker if configured
  const workerUrl = process.env.BACKEND_WORKER_URL?.trim().replace(/\/+$/, '');
  if (workerUrl) {
    try {
      const wFd = new FormData();
      wFd.append('file', file);
      wFd.append('name', name);
      wFd.append('barcode', barcode);
      const headers: Record<string, string> = {};
      if (process.env.WORKER_SECRET) headers['x-worker-secret'] = process.env.WORKER_SECRET;
      const wRes = await fetch(`${workerUrl}/generate-studio`, {
        method: 'POST',
        headers,
        body: wFd,
      });
      const wData = await wRes.json();
      if (wRes.ok && wData.processed) {
        if (wData.url) {
          return NextResponse.json(wData);
        }
        if (wData.imageBase64) {
          const workerBuf = Buffer.from(wData.imageBase64, 'base64');
          const webpBuf = await sharp(workerBuf)
            .rotate()
            .resize(800, 800, {
              fit: 'contain',
              background: { r: 255, g: 255, b: 255, alpha: 1 },
            })
            .webp({ quality: 84 })
            .toBuffer();

          const srv = createClient(url, serviceKey);
          const filePath = `${safeSlug}-${Date.now()}.webp`;
          const { error: uploadErr } = await srv.storage
            .from('product-images')
            .upload(filePath, webpBuf, {
              contentType: 'image/webp',
              cacheControl: '31536000',
              upsert: true,
            });
          if (uploadErr) {
            return NextResponse.json({ error: uploadErr.message }, { status: 500 });
          }
          const { data: pub } = srv.storage.from('product-images').getPublicUrl(filePath);
          return NextResponse.json({
            processed: true,
            url: pub.publicUrl,
            method: wData.method || 'worker',
            bytes: webpBuf.length,
            format: 'webp',
          });
        }
      }
      return NextResponse.json(
        {
          processed: false,
          canUseOriginal: true,
          error: wData.error || 'Worker studio generation failed.',
        },
        { status: 422 }
      );
    } catch {
      // Fallback to inline processing if worker is unreachable
    }
  }

  const sampleBuffer = Buffer.from(await file.arrayBuffer());
  const sampleMime = file.type || 'image/jpeg';

  let rawResultBuffer: Buffer | null = null;
  let method: 'web' | 'gemini' | null = null;
  let failureReason = 'No clean web image found.';

  // Step 1: Search web first (unless user explicitly requested Gemini background removal)
  if (mode !== 'gemini-only') {
    const webUrl = await findBestWebImage(name);
    if (webUrl) {
      try {
        const imgRes = await fetch(webUrl);
        if (imgRes.ok) {
          rawResultBuffer = Buffer.from(await imgRes.arrayBuffer());
          method = 'web';
        }
      } catch {
        // Fall through to Gemini
      }
    }
  }

  // Step 2: If no web photo found (or gemini-only), try OpenAI -> HuggingFace RMBG -> Remove.bg -> ClipDrop -> Gemini
  if (!rawResultBuffer) {
    const oai = await generateWithOpenAI(sampleBuffer, sampleMime, name);
    if (oai.buffer) {
      rawResultBuffer = oai.buffer;
      method = 'gemini';
    } else if (oai.error) {
      failureReason = oai.error;
    }
  }

  if (!rawResultBuffer) {
    const hfCutout = await removeBgWithHuggingFace(sampleBuffer);
    if (hfCutout) {
      rawResultBuffer = hfCutout;
      method = 'gemini';
    }
  }

  if (!rawResultBuffer) {
    const rbgCutout = await removeBgWithRemoveBg(sampleBuffer);
    if (rbgCutout) {
      rawResultBuffer = rbgCutout;
      method = 'gemini';
    }
  }

  if (!rawResultBuffer) {
    const cdCutout = await removeBgWithClipDrop(sampleBuffer);
    if (cdCutout) {
      rawResultBuffer = cdCutout;
      method = 'gemini';
    }
  }

  if (!rawResultBuffer) {
    const generated = await generateWithGemini(sampleBuffer, sampleMime, name);
    if (generated.buffer) {
      rawResultBuffer = generated.buffer;
      method = 'gemini';
    } else if (generated.error) {
      failureReason = generated.error;
    }
  }

  // Do NOT silently upload the raw sample photo if processing failed — ask the user first
  if (!rawResultBuffer || !method) {
    return NextResponse.json(
      {
        processed: false,
        canUseOriginal: true,
        error: failureReason,
      },
      { status: 422 }
    );
  }

  // Step 3: Final step — convert to crisp 800x800 WebP for fast loading & minimal storage
  const webpBuffer = await sharp(rawResultBuffer)
    .rotate()
    .resize(800, 800, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .webp({ quality: 84 })
    .toBuffer();

  // Step 4: Store in Supabase Storage `product-images` bucket
  const srv = createClient(url, serviceKey);
  const { data: buckets } = await srv.storage.listBuckets();
  if (!buckets?.some(b => b.name === 'product-images')) {
    await srv.storage.createBucket('product-images', {
      public: true,
      allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
      fileSizeLimit: 5242880,
    });
  }

  const filePath = `${safeSlug}-${Date.now()}.webp`;
  const { error: uploadError } = await srv.storage
    .from('product-images')
    .upload(filePath, webpBuffer, {
      contentType: 'image/webp',
      cacheControl: '31536000',
      upsert: true,
    });

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 500 });
  }

  const { data: publicData } = srv.storage.from('product-images').getPublicUrl(filePath);

  return NextResponse.json({
    processed: true,
    url: publicData.publicUrl,
    method,
    bytes: webpBuffer.length,
    format: 'webp',
  });
}
