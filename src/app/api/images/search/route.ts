import { NextResponse } from 'next/server';

export interface ImageSearchHit {
  url: string;
  title: string;
  source: string;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const query = (searchParams.get('q') || '').trim();

  if (!query || query.length < 2) {
    return NextResponse.json({ images: [] });
  }

  const hits: ImageSearchHit[] = [];

  // 1. Optional SerpAPI Google Images (if SERPAPI_KEY is configured)
  const serpKey = process.env.SERPAPI_KEY;
  if (serpKey) {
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
      }
    } catch {
      // Fallback to Open Food Facts / Open Beauty Facts
    }
  }

  // 2. Open Food Facts search
  if (hits.length < 6) {
    try {
      const offRes = await fetch(
        `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
          query
        )}&search_simple=1&action=process&json=1&page_size=8`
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
          if (hits.length >= 8) break;
        }
      }
    } catch {
      // Continue
    }
  }

  // 3. Open Beauty Facts search (soaps, toothpaste, shampoo)
  if (hits.length < 8) {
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
          if (hits.length >= 8) break;
        }
      }
    } catch {
      // Continue
    }
  }

  return NextResponse.json({ images: hits });
}
