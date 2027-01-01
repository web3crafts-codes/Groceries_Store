import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { getApiKeys } from '@/lib/apiKeys';
import { requireAdmin } from '@/lib/requireAdmin';

async function removeBgWithRemoveBg(sampleBuffer: Buffer): Promise<{ buffer: Buffer | null; error?: string }> {
  const keys = getApiKeys('REMOVEBG_API_KEYS', 'REMOVEBG_API_KEY');
  if (keys.length === 0) return { buffer: null };

  let lastErr = 'Remove.bg failed.';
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
      if (res.ok) return { buffer: Buffer.from(await res.arrayBuffer()) };
      lastErr = `Remove.bg HTTP ${res.status}`;
    } catch (e) {
      lastErr = e instanceof Error ? e.message : 'Remove.bg failed.';
    }
  }
  return { buffer: null, error: lastErr };
}

async function removeBgWithClipDrop(sampleBuffer: Buffer): Promise<{ buffer: Buffer | null; error?: string }> {
  const keys = getApiKeys('CLIPDROP_API_KEYS', 'CLIPDROP_API_KEY');
  if (keys.length === 0) return { buffer: null };

  let lastErr = 'ClipDrop failed.';
  for (const key of keys) {
    try {
      const fd = new FormData();
      fd.append('image_file', new Blob([new Uint8Array(sampleBuffer)]), 'product.jpg');
      const res = await fetch('https://clipdrop-api.co/remove-background/v1', {
        method: 'POST',
        headers: { 'x-api-key': key },
        body: fd,
      });
      if (res.ok) return { buffer: Buffer.from(await res.arrayBuffer()) };
      lastErr = `ClipDrop HTTP ${res.status}`;
    } catch (e) {
      lastErr = e instanceof Error ? e.message : 'ClipDrop failed.';
    }
  }
  return { buffer: null, error: lastErr };
}

async function removeBgWithPhotoRoom(sampleBuffer: Buffer): Promise<{ buffer: Buffer | null; error?: string }> {
  const keys = getApiKeys('PHOTOROOM_API_KEYS', 'PHOTOROOM_API_KEY');
  if (keys.length === 0) return { buffer: null };

  let lastErr = 'PhotoRoom failed.';
  for (const key of keys) {
    try {
      const fd = new FormData();
      fd.append('image_file', new Blob([new Uint8Array(sampleBuffer)]), 'product.jpg');
      const res = await fetch('https://sdk.photoroom.com/v1/segment', {
        method: 'POST',
        headers: { 'x-api-key': key },
        body: fd,
      });
      if (res.ok) return { buffer: Buffer.from(await res.arrayBuffer()) };
      lastErr = `PhotoRoom HTTP ${res.status}`;
    } catch (e) {
      lastErr = e instanceof Error ? e.message : 'PhotoRoom failed.';
    }
  }
  return { buffer: null, error: lastErr };
}

async function removeBgWithHuggingFace(sampleBuffer: Buffer): Promise<{ buffer: Buffer | null; error?: string }> {
  const hfTokens = getApiKeys('HF_TOKENS', 'HF_TOKEN');
  if (hfTokens.length === 0) return { buffer: null };

  let lastErr = 'Hugging Face RMBG-1.4 failed.';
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
      if (res.ok) return { buffer: Buffer.from(await res.arrayBuffer()) };
      lastErr = `HuggingFace RMBG HTTP ${res.status}`;
    } catch (e) {
      lastErr = e instanceof Error ? e.message : 'HuggingFace RMBG failed.';
    }
  }
  return { buffer: null, error: lastErr };
}

export async function POST(req: Request) {
  const adminCheck = await requireAdmin(req);
  if (adminCheck instanceof NextResponse) return adminCheck;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const barcode = String(formData.get('barcode') || 'product').trim();

  if (!file) {
    return NextResponse.json({ error: 'No image file provided.' }, { status: 400 });
  }

  const sampleBuffer = Buffer.from(await file.arrayBuffer());
  const safeSlug = barcode.replace(/[^a-zA-Z0-9_-]/g, '') || 'product';

  let cutoutBuffer: Buffer | null = null;
  let provider = '';
  const errors: string[] = [];

  for (const [name, fn] of [
    ['Remove.bg', removeBgWithRemoveBg],
    ['PhotoRoom', removeBgWithPhotoRoom],
    ['ClipDrop', removeBgWithClipDrop],
    ['HuggingFace RMBG-1.4', removeBgWithHuggingFace],
  ] as const) {
    const res = await fn(sampleBuffer);
    if (res.buffer) {
      cutoutBuffer = res.buffer;
      provider = name;
      break;
    }
    if (res.error) errors.push(res.error);
  }

  if (!cutoutBuffer) {
    return NextResponse.json(
      {
        removed: false,
        canUseOriginal: true,
        error:
          errors.length > 0
            ? errors.join('; ')
            : 'No background-removal API key configured (REMOVEBG_API_KEYS, PHOTOROOM_API_KEYS, CLIPDROP_API_KEYS, or HF_TOKENS).',
      },
      { status: 422 }
    );
  }

  // Convert isolated cutout onto clean 800x800 white WebP
  const webpBuffer = await sharp(cutoutBuffer)
    .rotate()
    .resize(800, 800, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .webp({ quality: 85 })
    .toBuffer();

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
    removed: true,
    url: publicData.publicUrl,
    provider,
    bytes: webpBuffer.length,
    format: 'webp',
  });
}
