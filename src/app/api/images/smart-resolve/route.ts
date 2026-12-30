import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

async function findBestWebImage(query: string): Promise<string | null> {
  if (!query || query.length < 2) return null;

  // 1. SerpAPI Google Images (if configured)
  const serpKey = process.env.SERPAPI_KEY;
  if (serpKey) {
    try {
      const serpRes = await fetch(
        `https://serpapi.com/search.json?engine=google_images&q=${encodeURIComponent(
          `${query} product pack`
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

  // 2. Open Food Facts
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

  // 3. Open Beauty Facts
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
): Promise<{ buffer: Buffer; mime: string } | null> {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey) return null;

  try {
    const prompt = `Using this sample product photo, generate a clean, studio-lit e-commerce product packshot of "${productName || 'this retail product'}" centered on a pure white background, sharp focus, high commercial quality, no extra clutter or hands.`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp-image-generation:generateContent?key=${encodeURIComponent(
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

    if (!res.ok) return null;
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const imgPart = parts.find(
      (p: { inlineData?: { data?: string; mimeType?: string } }) => p.inlineData?.data
    );
    if (!imgPart?.inlineData?.data) return null;

    return {
      buffer: Buffer.from(imgPart.inlineData.data, 'base64'),
      mime: imgPart.inlineData.mimeType || 'image/png',
    };
  } catch {
    return null;
  }
}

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
    return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 });
  }

  const authClient = createClient(url, anonKey);
  const { data: userData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !userData?.user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const name = String(formData.get('name') || '').trim();
  const barcode = String(formData.get('barcode') || 'product').trim();

  if (!file) {
    return NextResponse.json({ error: 'No sample image provided.' }, { status: 400 });
  }

  const sampleBuffer = Buffer.from(await file.arrayBuffer());
  const sampleMime = file.type || 'image/webp';
  const safeSlug = barcode.replace(/[^a-zA-Z0-9_-]/g, '') || 'product';

  let finalBuffer: Buffer = sampleBuffer;
  let finalMime = sampleMime;
  let ext = sampleMime.includes('webp') ? 'webp' : sampleMime.includes('png') ? 'png' : 'jpg';
  let method: 'web' | 'gemini' | 'upload-webp' = 'upload-webp';

  // Step 1: Try to find a clean web product photo
  const webUrl = await findBestWebImage(name);
  if (webUrl) {
    try {
      const imgRes = await fetch(webUrl);
      if (imgRes.ok) {
        const remoteMime = imgRes.headers.get('content-type') || 'image/jpeg';
        finalBuffer = Buffer.from(await imgRes.arrayBuffer());
        finalMime = remoteMime;
        ext = remoteMime.includes('webp') ? 'webp' : remoteMime.includes('png') ? 'png' : 'jpg';
        method = 'web';
      }
    } catch {
      // Fall through to Gemini
    }
  }

  // Step 2: If no web photo found, try Gemini image generation
  if (method === 'upload-webp') {
    const generated = await generateWithGemini(sampleBuffer, sampleMime, name);
    if (generated) {
      finalBuffer = generated.buffer;
      finalMime = generated.mime;
      ext = generated.mime.includes('webp') ? 'webp' : generated.mime.includes('png') ? 'png' : 'jpg';
      method = 'gemini';
    }
  }

  // Step 3: Store in Supabase Storage `product-images` bucket
  const srv = createClient(url, serviceKey);
  const { data: buckets } = await srv.storage.listBuckets();
  if (!buckets?.some(b => b.name === 'product-images')) {
    await srv.storage.createBucket('product-images', {
      public: true,
      allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
      fileSizeLimit: 5242880,
    });
  }

  const filePath = `${safeSlug}-${Date.now()}.${ext}`;
  const { error: uploadError } = await srv.storage
    .from('product-images')
    .upload(filePath, finalBuffer, {
      contentType: finalMime,
      cacheControl: '31536000',
      upsert: true,
    });

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 500 });
  }

  const { data: publicData } = srv.storage.from('product-images').getPublicUrl(filePath);

  return NextResponse.json({
    url: publicData.publicUrl,
    method,
    bytes: finalBuffer.length,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
}
