import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { getApiKeys } from '@/lib/apiKeys';
import { requireAdmin } from '@/lib/requireAdmin';

export async function POST(req: Request) {
  const adminCheck = await requireAdmin(req);
  if (adminCheck instanceof NextResponse) return adminCheck;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const barcode = String(formData.get('barcode') || 'product').trim();
  const provider = String(formData.get('provider') || 'removebg').trim();

  if (!file) {
    return NextResponse.json({ error: 'No image file provided.' }, { status: 400 });
  }

  const sampleBuffer = Buffer.from(await file.arrayBuffer());
  const safeSlug = barcode.replace(/[^a-zA-Z0-9_-]/g, '') || 'product';

  let cutoutBuffer: Buffer | null = null;
  let lastError = 'Background removal failed.';

  if (provider === 'photoroom') {
    const keys = getApiKeys('PHOTOROOM_API_KEYS', 'PHOTOROOM_API_KEY');
    if (keys.length === 0) {
      return NextResponse.json({ error: 'PHOTOROOM_API_KEYS is not configured.' }, { status: 500 });
    }
    for (const key of keys) {
      try {
        const fd = new FormData();
        fd.append('image_file', new Blob([new Uint8Array(sampleBuffer)]), 'product.jpg');
        const res = await fetch('https://sdk.photoroom.com/v1/segment', {
          method: 'POST',
          headers: { 'x-api-key': key },
          body: fd,
        });
        if (res.ok) {
          cutoutBuffer = Buffer.from(await res.arrayBuffer());
          break;
        }
        const errText = await res.text().catch(() => '');
        lastError = `Photoroom HTTP ${res.status}${errText ? `: ${errText.slice(0, 140)}` : ''}`;
      } catch (err: unknown) {
        lastError = err instanceof Error ? err.message : 'Photoroom request failed.';
      }
    }
  } else {
    const keys = getApiKeys('REMOVEBG_API_KEYS', 'REMOVEBG_API_KEY');
    if (keys.length === 0) {
      return NextResponse.json({ error: 'REMOVEBG_API_KEYS is not configured.' }, { status: 500 });
    }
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
        if (res.ok) {
          cutoutBuffer = Buffer.from(await res.arrayBuffer());
          break;
        }
        const errText = await res.text().catch(() => '');
        lastError = `Remove.bg HTTP ${res.status}${errText ? `: ${errText.slice(0, 140)}` : ''}`;
      } catch (err: unknown) {
        lastError = err instanceof Error ? err.message : 'Remove.bg request failed.';
      }
    }
  }

  if (!cutoutBuffer) {
    return NextResponse.json({ error: lastError }, { status: 422 });
  }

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
    provider,
    url: publicData.publicUrl,
    bytes: webpBuffer.length,
    format: 'webp',
  });
}
