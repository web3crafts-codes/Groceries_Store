import { NextResponse } from 'next/server';
import { getApiKeys } from '@/lib/apiKeys';
import { requireAdmin } from '@/lib/requireAdmin';

export interface ImageSearchHit {
  url: string;
  title: string;
  source: string;
}

const TARGET_COUNT = 24;
const MAX_RESULTS = 30;

async function searchBingImages(query: string): Promise<ImageSearchHit[]> {
  try {
    const html = await fetch(
      `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&form=HDRSC2`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
      }
    ).then(r => r.text());

    const results: ImageSearchHit[] = [];
    for (const m of html.matchAll(/murl&quot;:&quot;(https:\/\/[^&]+?)&quot;/g)) {
      const imgUrl = m[1];
      if (imgUrl && !results.some(r => r.url === imgUrl)) {
        results.push({ url: imgUrl, title: query, source: 'Bing Images' });
      }
      if (results.length >= 20) break;
    }
    return results;
  } catch {
    return [];
  }
}

async function searchDuckDuckGoImages(query: string): Promise<ImageSearchHit[]> {
  try {
    const html = await fetch(
      `https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    ).then(r => r.text());
    const match = html.match(/vqd=([^&"']+)/);
    if (!match?.[1]) return [];

    const data = await fetch(
      `https://duckduckgo.com/i.js?l=in-en&o=json&q=${encodeURIComponent(
        query
      )}&vqd=${encodeURIComponent(match[1])}&f=,,,&p=1`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    ).then(r => r.json());

    const results: ImageSearchHit[] = [];
    for (const item of data.results || []) {
      if (item.image && String(item.image).startsWith('https://')) {
        results.push({
          url: item.image,
          title: item.title || query,
          source: 'DuckDuckGo',
        });
      }
      if (results.length >= 15) break;
    }
    return results;
  } catch {
    return [];
  }
}

export async function GET(req: Request) {
  const adminCheck = await requireAdmin(req);
  if (adminCheck instanceof NextResponse) return adminCheck;

  const { searchParams } = new URL(req.url);
  const query = (searchParams.get('q') || '').trim();
  const extraTerms = (searchParams.get('terms') || '')
    .split('|')
    .map(t => t.trim())
    .filter(Boolean);

  if (!query || query.length < 2) {
    return NextResponse.json({ images: [] });
  }

  const queries = Array.from(
    new Set([query, `${query} product pack`, ...extraTerms])
  ).slice(0, 3);

  const hits: ImageSearchHit[] = [];
  const pushUnique = (items: ImageSearchHit[]) => {
    for (const h of items) {
      if (!hits.some(existing => existing.url === h.url)) {
        hits.push(h);
      }
      if (hits.length >= MAX_RESULTS) break;
    }
  };

  // 1. Optional SerpAPI Google Images (rotates through SERPAPI_KEYS / SERPAPI_KEY)
  const serpKeys = getApiKeys('SERPAPI_KEYS', 'SERPAPI_KEY');
  for (const serpKey of serpKeys) {
    try {
      const serpRes = await fetch(
        `https://serpapi.com/search.json?engine=google_images&q=${encodeURIComponent(
          `${query} product`
        )}&gl=in&num=12&api_key=${encodeURIComponent(serpKey)}`
      );
      if (serpRes.ok) {
        const serpData = await serpRes.json();
        const serpHits: ImageSearchHit[] = [];
        for (const img of serpData.images_results || []) {
          if (img.original?.startsWith('https://')) {
            serpHits.push({
              url: img.original,
              title: img.title || query,
              source: 'Google Images',
            });
          }
          if (serpHits.length >= 12) break;
        }
        pushUnique(serpHits);
        if (serpHits.length > 0) break;
      }
    } catch {
      // Try next SerpAPI key
    }
  }

  // 2. Broad Bing Images search across related terms
  for (const q of queries) {
    if (hits.length >= TARGET_COUNT) break;
    pushUnique(await searchBingImages(q));
  }

  // 3. DuckDuckGo Images
  if (hits.length < TARGET_COUNT) {
    pushUnique(await searchDuckDuckGoImages(`${query} product`));
  }

  // 4. Open Food Facts
  if (hits.length < MAX_RESULTS) {
    try {
      const offRes = await fetch(
        `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
          query
        )}&search_simple=1&action=process&json=1&page_size=12`
      );
      if (offRes.ok) {
        const offData = await offRes.json();
        const offHits: ImageSearchHit[] = [];
        for (const p of offData.products || []) {
          const img = p.image_front_url || p.image_url;
          if (img && img.startsWith('https://')) {
            offHits.push({
              url: img,
              title: p.product_name || query,
              source: 'Open Food Facts',
            });
          }
        }
        pushUnique(offHits);
      }
    } catch {
      // Continue
    }
  }

  // 5. Open Beauty Facts
  if (hits.length < MAX_RESULTS) {
    try {
      const obfRes = await fetch(
        `https://world.openbeautyfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
          query
        )}&search_simple=1&action=process&json=1&page_size=12`
      );
      if (obfRes.ok) {
        const obfData = await obfRes.json();
        const obfHits: ImageSearchHit[] = [];
        for (const p of obfData.products || []) {
          const img = p.image_front_url || p.image_url;
          if (img && img.startsWith('https://')) {
            obfHits.push({
              url: img,
              title: p.product_name || query,
              source: 'Open Beauty Facts',
            });
          }
        }
        pushUnique(obfHits);
      }
    } catch {
      // Continue
    }
  }

  return NextResponse.json({ images: hits.slice(0, MAX_RESULTS) });
}
