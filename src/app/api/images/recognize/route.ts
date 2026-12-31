import { NextResponse } from 'next/server';
import { getApiKeys } from '@/lib/apiKeys';
import { requireAdmin } from '@/lib/requireAdmin';

export interface RecognizedProduct {
  recognized: boolean;
  name: string;
  brand: string;
  unit: string;
  category: string;
  searchQuery: string;
}

export async function POST(req: Request) {
  const adminCheck = await requireAdmin(req);
  if (adminCheck instanceof NextResponse) return adminCheck;

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  if (!file) {
    return NextResponse.json({ error: 'No image file provided.' }, { status: 400 });
  }

  // Delegate to segregated Backend Worker if configured
  const workerUrl = process.env.BACKEND_WORKER_URL?.trim().replace(/\/+$/, '');
  if (workerUrl) {
    try {
      const wFd = new FormData();
      wFd.append('file', file);
      const headers: Record<string, string> = {};
      if (process.env.WORKER_SECRET) headers['x-worker-secret'] = process.env.WORKER_SECRET;
      const wRes = await fetch(`${workerUrl}/recognize`, {
        method: 'POST',
        headers,
        body: wFd,
      });
      if (wRes.ok) {
        const wData = await wRes.json();
        return NextResponse.json(wData);
      }
    } catch {
      // Fallback to inline recognition below
    }
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const mime = file.type || 'image/jpeg';
  const base64 = buffer.toString('base64');

  const prompt =
    'Act like Google Lens for retail/grocery products. 1) Read ALL visible text, brand name, exact product title, edition, and volume/weight (e.g. 100g, 500ml, Class 10). 2) If there is NO text (e.g. loose fruit, vegetable, unlabeled bottle), visually identify and guess the closest product. Return ONLY valid JSON: {"name":"","brand":"","unit":"","category":""}.';

  // 1. Try all configured Gemini API keys (free tier supports gemini-3.5-flash-lite)
  const geminiKeys = getApiKeys('GEMINI_API_KEYS', 'GEMINI_API_KEY');
  const geminiModels = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];

  for (const key of geminiKeys) {
    for (const model of geminiModels) {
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
                  parts: [
                    { text: prompt },
                    { inlineData: { mimeType: mime, data: base64 } },
                  ],
                },
              ],
            }),
          }
        );

        if (res.status === 429 || res.status === 401 || res.status === 403) {
          // Quota/auth failed on this key -> try next key
          break;
        }
        if (!res.ok) continue;

        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          const fullName = String(parsed.name || '').trim();
          const brand = String(parsed.brand || '').trim();
          const unit = String(parsed.unit || '').trim();
          const category = String(parsed.category || '').trim();
          if (fullName) {
            return NextResponse.json({
              recognized: true,
              name: fullName,
              brand,
              unit,
              category,
              searchQuery: [fullName, unit].filter(Boolean).join(' '),
            } satisfies RecognizedProduct);
          }
        }
      } catch {
        // Try next key/model
      }
    }
  }

  // 2. Fallback: Groq Vision API (if GROQ_API_KEYS / GROQ_API_KEY is configured)
  const groqKeys = getApiKeys('GROQ_API_KEYS', 'GROQ_API_KEY');
  for (const key of groqKeys) {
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
                { type: 'image_url', image_url: { url: `data:${mime};base64,${base64}` } },
              ],
            },
          ],
          temperature: 0.1,
        }),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const fullName = String(parsed.name || '').trim();
        if (fullName) {
          return NextResponse.json({
            recognized: true,
            name: fullName,
            brand: String(parsed.brand || '').trim(),
            unit: String(parsed.unit || '').trim(),
            category: String(parsed.category || '').trim(),
            searchQuery: fullName,
          } satisfies RecognizedProduct);
        }
      }
    } catch {
      // Try next Groq key
    }
  }

  return NextResponse.json({
    recognized: false,
    name: '',
    brand: '',
    unit: '',
    category: '',
    searchQuery: '',
  } satisfies RecognizedProduct);
}
