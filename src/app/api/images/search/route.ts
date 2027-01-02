import { NextResponse } from 'next/server';
import { getApiKeys } from '@/lib/apiKeys';
import { requireAdmin } from '@/lib/requireAdmin';

export interface ImageSearchHit {
  url: string;
  title: string;
  source: string;
}

const MAX_RESULTS = 28;

async function searchSerpApi(query: string): Promise<ImageSearchHit[]> {
  const serpKeys = getApiKeys('SERPAPI_KEYS', 'SERPAPI_KEY');
  for (const serpKey of serpKeys) {
    try {
      const serpRes = await fetch(
        `https://serpapi.com/search.json?engine=google_images&q=${encodeURIComponent(
          `${query} product`
        )}&gl=in&num=14&api_key=${encodeURIComponent(serpKey)}`,
        { signal: AbortSignal.timeout(4500) }
      );
      if (serpRes.ok) {
        const serpData = await serpRes.json();
        const hits: ImageSearchHit[] = [];
        for (const img of serpData.images_results || []) {
          if (img.original?.startsWith('https://')) {
            hits.push({ url: img.original, title: img.title || query, source: 'Google Images' });
          }
          if (hits.length >= 14) break;
        }
        if (hits.length > 0) return hits;
      }
    } catch {
      // Try next key
    }
  }
  return [];
}

async function searchBingImages(query: string): Promise<ImageSearchHit[]> {
  try {
    const html = await fetch(
      `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&form=HDRSC2`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(4500),
      }
    ).then(r => r.text());

    const results: ImageSearchHit[] = [];
    for (const m of html.matchAll(/murl&quot;:&quot;(https:\/\/[^&]+?)&quot;/g)) {
      const imgUrl = m[1];
      if (imgUrl && !results.some(r => r.url === imgUrl)) {
        results.push({ url: imgUrl, title: query, source: 'Bing Images' });
      }
      if (results.length >= 18) break;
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
      {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(4000),
      }
    ).then(r => r.text());
    const match = html.match(/vqd=([^&"']+)/);
    if (!match?.[1]) return [];

    const data = await fetch(
      `https://duckduckgo.com/i.js?l=in-en&o=json&q=${encodeURIComponent(
        query
      )}&vqd=${encodeURIComponent(match[1])}&f=,,,&p=1`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(4000),
      }
    ).then(r => r.json());

    const results: ImageSearchHit[] = [];
    for (const item of data.results || []) {
      if (item.image && String(item.image).startsWith('https://')) {
        results.push({ url: item.image, title: item.title || query, source: 'DuckDuckGo' });
      }
      if (results.length >= 12) break;
    }
    return results;
  } catch {
    return [];
  }
}

async function searchOpenFacts(base: string, source: string, query: string): Promise<ImageSearchHit[]> {
  try {
    const res = await fetch(
      `${base}/cgi/search.pl?search_terms=${encodeURIComponent(
        query
      )}&search_simple=1&action=process&json=1&page_size=10`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const out: ImageSearchHit[] = [];
    for (const p of data.products || []) {
      const img = p.image_front_url || p.image_url;
      if (img && img.startsWith('https://')) {
        out.push({ url: img, title: p.product_name || query, source });
      }
    }
    return out;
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

  const altQuery = extraTerms[0] || `${query} product pack`;

  // Run all providers in parallel with strict 4.5s timeouts for fast response
  const settled = await Promise.allSettled([
    searchSerpApi(query),
    searchBingImages(query),
    searchBingImages(altQuery),
    searchDuckDuckGoImages(`${query} product`),
    searchOpenFacts('https://world.openfoodfacts.org', 'Open Food Facts', query),
    searchOpenFacts('https://world.openbeautyfacts.org', 'Open Beauty Facts', query),
  ]);

  const hits: ImageSearchHit[] = [];
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    for (const h of res.value) {
      if (!hits.some(existing => existing.url === h.url)) {
        hits.push(h);
      }
      if (hits.length >= MAX_RESULTS) break;
    }
    if (hits.length >= MAX_RESULTS) break;
  }

  return NextResponse.json({ images: hits.slice(0, MAX_RESULTS) });
}
