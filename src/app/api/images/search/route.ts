import { NextResponse } from 'next/server';
import { getApiKeys } from '@/lib/apiKeys';
import { requireAdmin } from '@/lib/requireAdmin';

export interface ImageSearchHit {
  url: string;
  title: string;
  source: string;
}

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
      if (results.length >= 6) break;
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
          source: 'Web Search',
        });
      }
      if (results.length >= 6) break;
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

  if (!query || query.length < 2) {
    return NextResponse.json({ images: [] });
  }

  const hits: ImageSearchHit[] = [];

  // 1. Optional SerpAPI Google Images (rotates through SERPAPI_KEYS / SERPAPI_KEY)
  const serpKeys = getApiKeys('SERPAPI_KEYS', 'SERPAPI_KEY');
  for (const serpKey of serpKeys) {
    try {
      const serpRes = await fetch(
        `https://serpapi.com/search.json?engine=google_images&q=${encodeURIComponent(
          `${query} product pack`
        )}&gl=in&num=6&api_key=${encodeURIComponent(serpKey)}`
      );
      if (serpRes.ok) {
        const serpData = await serpRes.json();
        for (const img of serpData.images_results || []) {
          if (img.original?.startsWith('https://')) {
            hits.push({
              url: img.original,
              title: img.title || query,
              source: 'Google Images',
            });
          }
          if (hits.length >= 6) break;
        }
        if (hits.length > 0) break;
      }
    } catch {
      // Try next SerpAPI key
    }
  }

  // 2. Bing Images (reliable on Vercel / datacenter IPs)
  if (hits.length < 6) {
    const bingHits = await searchBingImages(`${query} product pack`);
    for (const h of bingHits) {
      if (!hits.some(existing => existing.url === h.url)) {
        hits.push(h);
      }
      if (hits.length >= 6) break;
    }
  }

  // 3. Free DuckDuckGo Images (India + Global retail packshots)
  if (hits.length < 6) {
    const ddgHits = await searchDuckDuckGoImages(`${query} product`);
    for (const h of ddgHits) {
      if (!hits.some(existing => existing.url === h.url)) {
        hits.push(h);
      }
      if (hits.length >= 6) break;
    }
  }

  // 3. Open Food Facts search
  if (hits.length < 6) {
    try {
      const offRes = await fetch(
        `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
          query
        )}&search_simple=1&action=process&json=1&page_size=6`
      );
      if (offRes.ok) {
        const offData = await offRes.json();
        for (const p of offData.products || []) {
          const img = p.image_front_url || p.image_url;
          if (img && img.startsWith('https://') && !hits.some(h => h.url === img)) {
            hits.push({
              url: img,
              title: p.product_name || query,
              source: 'Open Food Facts',
            });
          }
          if (hits.length >= 6) break;
        }
      }
    } catch {
      // Continue
    }
  }

  // 4. Open Beauty Facts search (soaps, toothpaste, shampoo)
  if (hits.length < 6) {
    try {
      const obfRes = await fetch(
        `https://world.openbeautyfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
          query
        )}&search_simple=1&action=process&json=1&page_size=6`
      );
      if (obfRes.ok) {
        const obfData = await obfRes.json();
        for (const p of obfData.products || []) {
          const img = p.image_front_url || p.image_url;
          if (img && img.startsWith('https://') && !hits.some(h => h.url === img)) {
            hits.push({
              url: img,
              title: p.product_name || query,
              source: 'Open Beauty Facts',
            });
          }
          if (hits.length >= 6) break;
        }
      }
    } catch {
      // Continue
    }
  }

  return NextResponse.json({ images: hits.slice(0, 6) });
}
