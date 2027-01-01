import { NextResponse } from 'next/server';
import { getApiKeys } from '@/lib/apiKeys';
import { requireAdmin } from '@/lib/requireAdmin';

export interface RecognizedProduct {
  recognized: boolean;
  name: string;
  brand: string;
  unit: string;
  category: string;
  categoryId: string;
  searchTerms: string[];
}

const STORE_CATEGORY_MAP = [
  { id: 'cat_bath_soap', label: 'Bath, Soaps & Body Wash', keywords: ['soap', 'body wash', 'bath', 'shower'] },
  { id: 'cat_oral_care', label: 'Oral Care & Toothpaste', keywords: ['toothpaste', 'toothbrush', 'oral', 'mouthwash', 'dental'] },
  { id: 'cat_daily_groceries', label: 'Daily Groceries & Cooking', keywords: ['masala', 'spice', 'atta', 'flour', 'rice', 'oil', 'salt', 'dal', 'pulse', 'grocery', 'noodle', 'sauce'] },
  { id: 'cat_staples', label: 'Organic Staples & Grains', keywords: ['organic', 'grain', 'quinoa', 'oats', 'millet'] },
  { id: 'cat_snacks', label: 'Snacks & Munchies', keywords: ['biscuit', 'cookie', 'chips', 'snack', 'namkeen', 'chocolate', 'toffee', 'candy'] },
  { id: 'cat_dairy', label: 'Dairy & Eggs', keywords: ['milk', 'cheese', 'butter', 'paneer', 'curd', 'yogurt', 'egg', 'dairy'] },
  { id: 'cat_bakery', label: 'Bakery & Bread', keywords: ['bread', 'bun', 'cake', 'bakery', 'toast', 'rusk'] },
  { id: 'cat_beverages', label: 'Cold Beverages & Juices', keywords: ['juice', 'tea', 'coffee', 'drink', 'soda', 'cola', 'water', 'beverage'] },
  { id: 'cat_personal', label: 'Personal Care', keywords: ['shampoo', 'cream', 'lotion', 'sunscreen', 'face wash', 'hair', 'deodorant', 'personal'] },
  { id: 'cat_household', label: 'Household & Cleaning', keywords: ['detergent', 'dishwash', 'cleaner', 'tissue', 'mop', 'household', 'surf'] },
  { id: 'cat_produce', label: 'Fruits & Vegetables', keywords: ['fruit', 'vegetable', 'apple', 'banana', 'tomato', 'onion', 'potato', 'produce'] },
  { id: 'cat_frozen', label: 'Frozen Foods', keywords: ['frozen', 'ice cream', 'peas', 'nuggets'] },
];

function mapCategoryId(categoryText: string, nameText: string): string {
  const combined = `${categoryText} ${nameText}`.toLowerCase();
  for (const cat of STORE_CATEGORY_MAP) {
    if (cat.keywords.some(kw => combined.includes(kw))) {
      return cat.id;
    }
  }
  return 'cat_daily_groceries';
}

export async function POST(req: Request) {
  const adminCheck = await requireAdmin(req);
  if (adminCheck instanceof NextResponse) return adminCheck;

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  if (!file) {
    return NextResponse.json({ error: 'No image file provided.' }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const mime = file.type || 'image/jpeg';
  const base64 = buffer.toString('base64');

  const prompt =
    'Analyze this retail product photo thoroughly. Read ALL visible text, brand name, exact product title, edition, and weight/volume (e.g. 100g, 500ml). If there is no text, visually identify the product. Also choose the best store category from: Fruits & Vegetables, Dairy & Eggs, Bakery & Bread, Snacks & Munchies, Cold Beverages & Juices, Organic Staples & Grains, Household & Cleaning, Personal Care, Frozen Foods, Bath, Soaps & Body Wash, Oral Care & Toothpaste, Daily Groceries & Cooking. Return ONLY valid JSON: {"name":"","brand":"","unit":"","category":"","searchTerms":["term 1","term 2","term 3"]}.';

  // 1. Try Gemini Vision keys (free tier: gemini-3.5-flash-lite)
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

        if (res.status === 429 || res.status === 401 || res.status === 403) break;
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
          const rawTerms: string[] = Array.isArray(parsed.searchTerms)
            ? parsed.searchTerms.map((t: unknown) => String(t).trim()).filter(Boolean)
            : [];
          const searchTerms = Array.from(
            new Set([fullName, [fullName, unit].filter(Boolean).join(' '), ...rawTerms].filter(Boolean))
          ).slice(0, 4);

          if (fullName) {
            return NextResponse.json({
              recognized: true,
              name: fullName,
              brand,
              unit,
              category,
              categoryId: mapCategoryId(category, fullName),
              searchTerms,
            } satisfies RecognizedProduct);
          }
        }
      } catch {
        // Try next key/model
      }
    }
  }

  // 2. Fallback: Groq Vision API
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
        const unit = String(parsed.unit || '').trim();
        const category = String(parsed.category || '').trim();
        const rawTerms: string[] = Array.isArray(parsed.searchTerms)
          ? parsed.searchTerms.map((t: unknown) => String(t).trim()).filter(Boolean)
          : [];
        const searchTerms = Array.from(
          new Set([fullName, [fullName, unit].filter(Boolean).join(' '), ...rawTerms].filter(Boolean))
        ).slice(0, 4);

        if (fullName) {
          return NextResponse.json({
            recognized: true,
            name: fullName,
            brand: String(parsed.brand || '').trim(),
            unit,
            category,
            categoryId: mapCategoryId(category, fullName),
            searchTerms,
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
    categoryId: 'cat_daily_groceries',
    searchTerms: [],
  } satisfies RecognizedProduct);
}
