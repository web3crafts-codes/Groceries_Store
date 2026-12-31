import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';

export async function POST(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !serviceKey || !anonKey) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 500 });
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return NextResponse.json({ error: 'Please sign in first to upload product images.' }, { status: 401 });
  }

  const authClient = createClient(url, anonKey);
  const { data: userData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !userData?.user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }

  const srv = createClient(url, serviceKey);

  // Ensure bucket exists
  const { data: buckets } = await srv.storage.listBuckets();
  if (!buckets?.some(b => b.name === 'product-images')) {
    await srv.storage.createBucket('product-images', {
      public: true,
      allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
      fileSizeLimit: 5242880,
    });
  }

  const contentType = req.headers.get('content-type') || '';

  let fileBuffer: Buffer;
  let ext = 'webp';
  let uploadMime = 'image/webp';
  let safeSlug = `prod-${Date.now()}`;

  if (contentType.includes('multipart/form-data')) {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const barcode = String(formData.get('barcode') || '').trim();
    if (!file) {
      return NextResponse.json({ error: 'No image file provided.' }, { status: 400 });
    }
    const arrayBuffer = await file.arrayBuffer();
    fileBuffer = Buffer.from(arrayBuffer);
    if (file.type === 'image/png') {
      ext = 'png';
      uploadMime = 'image/png';
    } else if (file.type === 'image/jpeg') {
      ext = 'jpg';
      uploadMime = 'image/jpeg';
    }
    if (barcode) {
      safeSlug = barcode.replace(/[^a-zA-Z0-9_-]/g, '');
    }
  } else {
    const body = await req.json();
    const sourceUrl = String(body.sourceUrl || '').trim();
    const barcode = String(body.barcode || '').trim();
    if (!sourceUrl.startsWith('https://')) {
      return NextResponse.json({ error: 'Valid HTTPS sourceUrl required.' }, { status: 400 });
    }
    const imgRes = await fetch(sourceUrl);
    if (!imgRes.ok) {
      return NextResponse.json({ error: 'Could not download remote image.' }, { status: 400 });
    }
    const remoteMime = imgRes.headers.get('content-type') || 'image/jpeg';
    const arrayBuffer = await imgRes.arrayBuffer();
    fileBuffer = Buffer.from(arrayBuffer);
    if (remoteMime.includes('webp')) {
      ext = 'webp';
      uploadMime = 'image/webp';
    } else if (remoteMime.includes('png')) {
      ext = 'png';
      uploadMime = 'image/png';
    } else {
      ext = 'jpg';
      uploadMime = 'image/jpeg';
    }
    if (barcode) {
      safeSlug = barcode.replace(/[^a-zA-Z0-9_-]/g, '');
    }
  }

  // Always convert final image to 800x800 WebP for fast e-commerce loading
  const webpBuffer = await sharp(fileBuffer)
    .rotate()
    .resize(800, 800, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .webp({ quality: 84 })
    .toBuffer();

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
    url: publicData.publicUrl,
    bytes: webpBuffer.length,
    format: 'webp',
  });
}
