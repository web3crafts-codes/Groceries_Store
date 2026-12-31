import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';

async function findBestWebImage(query: string): Promise<string | null> {
  if (!query || query.length < 2) return null;

  // 1. SerpAPI Google Images (if configured)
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
): Promise<Buffer | null> {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey) return null;

  const prompt = `Extract ONLY the main retail product (${
    productName || 'the packaged grocery or personal care item'
  }) from this photo. Completely erase any hands, fingers, table, and background clutter. Generate a high-resolution, studio-lit e-commerce product packshot of this exact product centered upright on a clean, bright white background with soft commercial studio lighting and a subtle contact shadow. Keep the product label and packaging sharp and accurate.`;

  const models = [
    'gemini-2.0-flash-exp-image-generation',
    'gemini-2.5-flash-image',
  ];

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

      if (!res.ok) continue;
      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find(
        (p: { inlineData?: { data?: string } }) => p.inlineData?.data
      );
      if (imgPart?.inlineData?.data) {
        return Buffer.from(imgPart.inlineData.data, 'base64');
      }
    } catch {
      // Try next model
    }
  }

  return null;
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
  const mode = String(formData.get('mode') || 'auto').trim();

  if (!file) {
    return NextResponse.json({ error: 'No sample image provided.' }, { status: 400 });
  }

  const sampleBuffer = Buffer.from(await file.arrayBuffer());
  const sampleMime = file.type || 'image/jpeg';
  const safeSlug = barcode.replace(/[^a-zA-Z0-9_-]/g, '') || 'product';

  let rawResultBuffer: Buffer = sampleBuffer;
  let method: 'web' | 'gemini' | 'upload-webp' = 'upload-webp';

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

  // Step 2: If no web photo found (or gemini-only), erase background & regenerate with Gemini
  if (method === 'upload-webp') {
    const generated = await generateWithGemini(sampleBuffer, sampleMime, name);
    if (generated) {
      rawResultBuffer = generated;
      method = 'gemini';
    }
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
    url: publicData.publicUrl,
    method,
    bytes: webpBuffer.length,
    format: 'webp',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
}
