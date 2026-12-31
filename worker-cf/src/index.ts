interface Env {
  AI?: {
    run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
  };
  WORKER_SECRET?: string;
  GEMINI_API_KEY?: string;
  GEMINI_API_KEYS?: string;
  GROQ_API_KEY?: string;
  GROQ_API_KEYS?: string;
  HF_TOKEN?: string;
  HF_TOKENS?: string;
  OPENAI_API_KEY?: string;
  OPENAI_API_KEYS?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

function getKeys(env: Env, plural: keyof Env, single?: keyof Env): string[] {
  const raw = [
    (env[plural] as string) || '',
    single ? ((env[single] as string) || '') : '',
  ]
    .join(',')
    .split(/[,\n]+/)
    .map(k => k.replace(/['"\s]+/g, '').trim())
    .filter(Boolean);
  return Array.from(new Set(raw));
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function verifySecret(req: Request, env: Env): Response | null {
  const expected = (env.WORKER_SECRET || '').trim();
  if (!expected) {
    return json({ error: 'WORKER_SECRET is not configured (fail-closed).' }, 503);
  }
  const provided = req.headers.get('x-worker-secret') || '';
  if (provided !== expected) {
    return json({ error: 'Unauthorized worker request.' }, 401);
  }
  return null;
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function handleBarcode(code: string): Promise<Response> {
  const clean = decodeURIComponent(code).trim().replace(/\s+/g, '');
  if (clean.length < 4) return json({ error: 'Invalid barcode' }, 400);

  for (const [source, base] of [
    ['openfoodfacts', 'https://world.openfoodfacts.org'],
    ['openbeautyfacts', 'https://world.openbeautyfacts.org'],
  ] as const) {
    try {
      const r = await fetch(`${base}/api/v2/product/${encodeURIComponent(clean)}.json`);
      if (r.ok) {
        const d = (await r.json()) as { status?: number; product?: Record<string, string> };
        const p = d.product;
        const name = p?.product_name || p?.product_name_en || p?.generic_name;
        if (d.status === 1 && name) {
          const brand = (p?.brands || '').split(',')[0].trim();
          const fullName =
            brand && !name.toLowerCase().includes(brand.toLowerCase())
              ? `${brand} ${name}`.trim()
              : name;
          let price: number | null = null;
          try {
            const pr = await fetch(
              `https://prices.openfoodfacts.org/api/v1/prices?product_code=${encodeURIComponent(
                clean
              )}&page_size=5`
            );
            if (pr.ok) {
              const pd = (await pr.json()) as {
                items?: Array<{ currency?: string; price?: number }>;
              };
              const inr = pd.items?.find(i => i.currency === 'INR' && typeof i.price === 'number');
              const anyP = pd.items?.find(i => typeof i.price === 'number');
              price = inr?.price ?? anyP?.price ?? null;
            }
          } catch {
            // ignore price lookup error
          }
          return json({
            found: true,
            source,
            barcode: clean,
            name: fullName,
            brand: p?.brands || '',
            unit: p?.quantity || '1 pack',
            categoryHint: p?.categories || '',
            description: p?.generic_name || `${fullName} (Barcode: ${clean})`,
            imageUrl: p?.image_front_url || p?.image_url || '',
            price,
            mrp: price,
          });
        }
      }
    } catch {
      // continue
    }
  }

  if (/^97[89]\d{10}$/.test(clean)) {
    try {
      const gb = await fetch(
        `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(clean)}`
      );
      if (gb.ok) {
        const gd = (await gb.json()) as {
          items?: Array<{
            volumeInfo?: {
              title?: string;
              authors?: string[];
              publisher?: string;
              pageCount?: number;
              description?: string;
              imageLinks?: { thumbnail?: string };
            };
          }>;
        };
        const vol = gd.items?.[0]?.volumeInfo;
        if (vol?.title) {
          const authors = (vol.authors || []).join(', ');
          return json({
            found: true,
            source: 'googlebooks',
            barcode: clean,
            name: authors ? `${vol.title} — ${authors}` : vol.title,
            brand: vol.publisher || authors || 'Book',
            unit: vol.pageCount ? `${vol.pageCount} pages` : '1 book',
            categoryHint: 'Books & Stationery',
            description: (vol.description || '').slice(0, 180),
            imageUrl: (vol.imageLinks?.thumbnail || '').replace('http://', 'https://'),
            price: null,
            mrp: null,
          });
        }
      }
    } catch {
      // continue
    }
  }

  try {
    const upc = await fetch(
      `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(clean)}`
    );
    if (upc.ok) {
      const ud = (await upc.json()) as {
        items?: Array<{
          title?: string;
          brand?: string;
          size?: string;
          weight?: string;
          category?: string;
          description?: string;
          images?: string[];
          highest_recorded_price?: number;
          lowest_recorded_price?: number;
        }>;
      };
      const item = ud.items?.[0];
      if (item?.title) {
        const mrp = item.highest_recorded_price ? Number(item.highest_recorded_price) : null;
        const price = item.lowest_recorded_price ? Number(item.lowest_recorded_price) : mrp;
        return json({
          found: true,
          source: 'upcitemdb',
          barcode: clean,
          name: item.title,
          brand: item.brand || '',
          unit: item.size || item.weight || '1 unit',
          categoryHint: item.category || '',
          description: (item.description || '').slice(0, 180),
          imageUrl: item.images?.[0] || '',
          price,
          mrp,
        });
      }
    }
  } catch {
    // fallback
  }

  return json({
    found: false,
    source: 'none',
    barcode: clean,
    name: '',
    brand: '',
    unit: '1 unit',
    categoryHint: '',
    description: `Barcode: ${clean}`,
    imageUrl: '',
    price: null,
    mrp: null,
  });
}

async function handleRecognize(req: Request, env: Env): Promise<Response> {
  const fd = await req.formData();
  const file = fd.get('file') as File | null;
  if (!file) return json({ error: 'No image file provided' }, 400);

  const mime = file.type || 'image/jpeg';
  const b64 = arrayBufferToBase64(await file.arrayBuffer());

  const prompt =
    'Act like Google Lens for retail/grocery products. 1) Read ALL visible text, brand name, exact product title, edition, and weight/volume (e.g. 100g, 500ml). 2) If there is NO text, visually identify and guess the closest product. Return ONLY valid JSON: {"name":"","brand":"","unit":"","category":"","searchQuery":""}.';

  for (const key of getKeys(env, 'GEMINI_API_KEYS', 'GEMINI_API_KEY')) {
    for (const model of ['gemini-3.5-flash-lite', 'gemini-3.8-flash']) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
            key
          )}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [{ text: prompt }, { inlineData: { mimeType: mime, data: b64 } }],
                },
              ],
            }),
          }
        );
        if (res.status === 429 || res.status === 401 || res.status === 403) break;
        if (!res.ok) continue;
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const match = text.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]) as Record<string, string>;
          const name = String(parsed.name || '').trim();
          if (name) {
            return json({
              recognized: true,
              name,
              brand: String(parsed.brand || '').trim(),
              unit: String(parsed.unit || '').trim(),
              category: String(parsed.category || '').trim(),
              searchQuery: String(parsed.searchQuery || name).trim(),
            });
          }
        }
      } catch {
        // try next
      }
    }
  }

  for (const key of getKeys(env, 'GROQ_API_KEYS', 'GROQ_API_KEY')) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'llama-3.2-90b-vision-preview',
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } },
              ],
            },
          ],
          temperature: 0.1,
        }),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content || '';
      const match = text.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]) as Record<string, string>;
        const name = String(parsed.name || '').trim();
        if (name) {
          return json({
            recognized: true,
            name,
            brand: String(parsed.brand || '').trim(),
            unit: String(parsed.unit || '').trim(),
            category: String(parsed.category || '').trim(),
            searchQuery: String(parsed.searchQuery || name).trim(),
          });
        }
      }
    } catch {
      // try next
    }
  }

  return json({ recognized: false, name: '', brand: '', unit: '', category: '', searchQuery: '' });
}

async function handleGenerateStudio(req: Request, env: Env): Promise<Response> {
  const fd = await req.formData();
  const file = fd.get('file') as File | null;
  const name = String(fd.get('name') || '').trim();
  if (!file) return json({ error: 'No sample image provided' }, 400);

  const sampleBuf = await file.arrayBuffer();
  const sampleMime = file.type || 'image/jpeg';
  const sampleB64 = arrayBufferToBase64(sampleBuf);

  const studioPrompt = `Transform the retail product (${
    name || 'packaged product'
  }) in this photo into a high-resolution commercial e-commerce studio packshot. Keep the exact brand name, logo, colors, and label text faithful to the original product. Erase any hands, desk, table, or clutter. Straighten it upright at a clean 3/4 studio angle on a pure white background (#FFFFFF) with bright softbox studio lighting and a subtle natural contact shadow.`;

  const errors: string[] = [];

  // 1. OpenAI gpt-image-1
  for (const key of getKeys(env, 'OPENAI_API_KEYS', 'OPENAI_API_KEY')) {
    try {
      const oaiFd = new FormData();
      oaiFd.append('model', 'gpt-image-1');
      oaiFd.append('image', new Blob([sampleBuf], { type: sampleMime }), 'product.png');
      oaiFd.append('prompt', studioPrompt);
      oaiFd.append('size', '1024x1024');
      const res = await fetch('https://api.openai.com/v1/images/edits', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}` },
        body: oaiFd,
      });
      if (res.ok) {
        const d = (await res.json()) as { data?: Array<{ b64_json?: string }> };
        const b64 = d.data?.[0]?.b64_json;
        if (b64) {
          return json({
            processed: true,
            imageBase64: b64,
            mimeType: 'image/png',
            method: 'openai:gpt-image-1',
          });
        }
      }
      errors.push(`OpenAI HTTP ${res.status}`);
    } catch (e) {
      errors.push(`OpenAI: ${e instanceof Error ? e.message : 'failed'}`);
    }
  }

  // 2. Gemini image generation
  for (const key of getKeys(env, 'GEMINI_API_KEYS', 'GEMINI_API_KEY')) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${encodeURIComponent(
          key
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: studioPrompt },
                  { inlineData: { mimeType: sampleMime, data: sampleB64 } },
                ],
              },
            ],
            generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
          }),
        }
      );
      if (res.ok) {
        const d = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
          }>;
        };
        const part = d.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data);
        if (part?.inlineData?.data) {
          return json({
            processed: true,
            imageBase64: part.inlineData.data,
            mimeType: part.inlineData.mimeType || 'image/png',
            method: 'gemini:2.5-flash-image',
          });
        }
      }
      errors.push(`Gemini HTTP ${res.status}`);
    } catch (e) {
      errors.push(`Gemini: ${e instanceof Error ? e.message : 'failed'}`);
    }
  }

  // 3. Cloudflare Workers AI free fallback (10,000 Neurons/day)
  if (env.AI && name) {
    try {
      const cfOut = (await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
        prompt: `Commercial e-commerce studio product packshot of "${name}", centered upright on a pure white background (#FFFFFF), soft studio lighting, subtle contact shadow, crisp packaging`,
      })) as { image?: string } | ReadableStream;

      if (cfOut && typeof cfOut === 'object' && 'image' in cfOut && cfOut.image) {
        return json({
          processed: true,
          imageBase64: cfOut.image,
          mimeType: 'image/png',
          method: 'cloudflare-ai:flux-1-schnell',
        });
      }
    } catch (e) {
      errors.push(`Cloudflare AI: ${e instanceof Error ? e.message : 'failed'}`);
    }
  }

  return json(
    {
      processed: false,
      canUseOriginal: true,
      error: errors.join('; ') || 'No studio image generation provider succeeded.',
    },
    422
  );
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === '/health') {
      return json({
        ok: true,
        service: 'groceries-store-worker',
        hasAiBinding: Boolean(env.AI),
        hasSecret: Boolean(env.WORKER_SECRET),
      });
    }

    const authErr = verifySecret(req, env);
    if (authErr) return authErr;

    if (req.method === 'GET' && url.pathname.startsWith('/barcode/')) {
      const code = url.pathname.slice('/barcode/'.length);
      return handleBarcode(code);
    }

    if (req.method === 'POST' && url.pathname === '/recognize') {
      return handleRecognize(req, env);
    }

    if (req.method === 'POST' && url.pathname === '/generate-studio') {
      return handleGenerateStudio(req, env);
    }

    return json({ error: 'Not found' }, 404);
  },
};
