import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export interface BarcodeLookupResult {
  found: boolean;
  source: 'store' | 'openfoodfacts' | 'openbeautyfacts' | 'upcitemdb' | 'none';
  barcode: string;
  name: string;
  brand: string;
  unit: string;
  categoryHint: string;
  description: string;
  imageUrl: string;
  price: number | null;
  mrp: number | null;
  stockQuantity?: number;
  storeProductId?: string;
  storeSlug?: string;
}

function getServerSupabase(schema: 'freshmart' | 'catalog' = 'freshmart') {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { db: { schema } });
}

async function fetchOpenPrice(code: string): Promise<number | null> {
  try {
    const res = await fetch(
      `https://prices.openfoodfacts.org/api/v1/prices?product_code=${encodeURIComponent(code)}&page_size=5`,
      { next: { revalidate: 3600 } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const items: Array<{ price?: number; currency?: string }> = data?.items || [];
    const inr = items.find(i => i.currency === 'INR' && typeof i.price === 'number');
    if (inr?.price) return Number(inr.price);
    const anyPrice = items.find(i => typeof i.price === 'number');
    return anyPrice?.price ? Number(anyPrice.price) : null;
  } catch {
    return null;
  }
}

export async function GET(
  _req: Request,
  { params }: { params: { code: string } }
) {
  const rawCode = decodeURIComponent(params.code || '').trim();
  const code = rawCode.replace(/\s+/g, '');

  if (!code || code.length < 4) {
    return NextResponse.json({ error: 'Invalid barcode' }, { status: 400 });
  }

  // Build normalized variants (handles UPC-A 12-digit vs EAN-13 0-padded)
  const variants = Array.from(
    new Set([
      code,
      code.length === 12 ? `0${code}` : code,
      code.length === 13 && code.startsWith('0') ? code.slice(1) : code,
    ])
  ).filter(Boolean);

  const orConditions = variants
    .flatMap(v => [
      `id.eq.barcode_${v}`,
      `slug.ilike.%${v}%`,
      `description.ilike.%${v}%`,
    ])
    .join(',');

  // 1. Check if product already exists in our Supabase store (`freshmart.products`)
  try {
    const sb = getServerSupabase('freshmart');
    if (sb) {
      const { data: existing } = await sb
        .from('products')
        .select('id, name, slug, unit, price, compare_at_price, description, image_url, category_id, stock_quantity')
        .or(orConditions)
        .limit(1)
        .maybeSingle();

      if (existing) {
        return NextResponse.json(
          {
            found: true,
            source: 'store',
            barcode: code,
            name: existing.name,
            brand: 'Store Inventory',
            unit: existing.unit || '1 unit',
            categoryHint: existing.category_id || 'cat_daily_groceries',
            description: existing.description || '',
            imageUrl: existing.image_url || '',
            price: Number(existing.price),
            mrp: existing.compare_at_price ? Number(existing.compare_at_price) : Number(existing.price),
            stockQuantity: Number(existing.stock_quantity ?? 25),
            storeProductId: existing.id,
            storeSlug: existing.slug,
          } satisfies BarcodeLookupResult,
          { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' } }
        );
      }
    }
  } catch {
    // Continue to shared catalog & external barcode databases
  }

  // 2. Check shared multi-project `catalog.products` schema if available
  try {
    const catSb = getServerSupabase('catalog');
    if (catSb) {
      const { data: catProd } = await catSb
        .from('products')
        .select('*')
        .in('barcode', variants)
        .limit(1)
        .maybeSingle();

      if (catProd) {
        return NextResponse.json({
          found: true,
          source: 'openfoodfacts',
          barcode: code,
          name: catProd.name,
          brand: catProd.brand || 'Shared Catalog',
          unit: catProd.unit || '1 unit',
          categoryHint: catProd.category_name || 'cat_daily_groceries',
          description: catProd.description || '',
          imageUrl: catProd.image_url || '',
          price: Number(catProd.price),
          mrp: catProd.mrp ? Number(catProd.mrp) : Number(catProd.price),
        } satisfies BarcodeLookupResult);
      }
    }
  } catch {
    // Catalog schema not yet created/exposed; continue
  }

  // 3. If BACKEND_WORKER_URL is configured, delegate external multi-API barcode lookup to the segregated worker
  const workerUrl = process.env.BACKEND_WORKER_URL?.trim().replace(/\/+$/, '');
  if (workerUrl) {
    try {
      const headers: Record<string, string> = {};
      if (process.env.WORKER_SECRET) headers['x-worker-secret'] = process.env.WORKER_SECRET;
      const wRes = await fetch(`${workerUrl}/barcode/${encodeURIComponent(code)}`, {
        headers,
        cache: 'no-store',
      });
      if (wRes.ok) {
        const wData = await wRes.json();
        return NextResponse.json(wData, {
          headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' },
        });
      }
    } catch {
      // Fallback to local external lookups below
    }
  }

  // 4. Query Open Food Facts (groceries, snacks, beverages, staples)
  try {
    const offRes = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
      { next: { revalidate: 3600 } }
    );
    if (offRes.ok) {
      const offData = await offRes.json();
      if (offData?.status === 1 && offData?.product) {
        const p = offData.product;
        const name = p.product_name || p.product_name_en || p.generic_name || '';
        if (name) {
          const openPrice = await fetchOpenPrice(code);
          return NextResponse.json({
            found: true,
            source: 'openfoodfacts',
            barcode: code,
            name: p.brands ? `${p.brands.split(',')[0].trim()} ${name}`.trim() : name,
            brand: p.brands || '',
            unit: p.quantity || '1 pack',
            categoryHint: p.categories || '',
            description: p.generic_name || p.ingredients_text?.slice(0, 180) || `${name} (Barcode: ${code})`,
            imageUrl: p.image_front_url || p.image_url || '',
            price: openPrice,
            mrp: openPrice,
          } satisfies BarcodeLookupResult);
        }
      }
    }
  } catch {
    // Continue to next source
  }

  // 3. Query Open Beauty Facts (soaps, toothpaste, shampoo, personal care)
  try {
    const obfRes = await fetch(
      `https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
      { next: { revalidate: 3600 } }
    );
    if (obfRes.ok) {
      const obfData = await obfRes.json();
      if (obfData?.status === 1 && obfData?.product) {
        const p = obfData.product;
        const name = p.product_name || p.product_name_en || p.generic_name || '';
        if (name) {
          const openPrice = await fetchOpenPrice(code);
          return NextResponse.json({
            found: true,
            source: 'openbeautyfacts',
            barcode: code,
            name: p.brands ? `${p.brands.split(',')[0].trim()} ${name}`.trim() : name,
            brand: p.brands || '',
            unit: p.quantity || '1 unit',
            categoryHint: p.categories || 'Personal Care',
            description: p.generic_name || `${name} (Barcode: ${code})`,
            imageUrl: p.image_front_url || p.image_url || '',
            price: openPrice,
            mrp: openPrice,
          } satisfies BarcodeLookupResult);
        }
      }
    }
  } catch {
    // Continue to next source
  }

  // 4. If ISBN-13 (starts with 978 or 979), check Google Books & Open Library
  if (/^97[89]\d{10}$/.test(code)) {
    try {
      const gbRes = await fetch(
        `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(code)}`,
        { next: { revalidate: 3600 } }
      );
      if (gbRes.ok) {
        const gbData = await gbRes.json();
        const vol = gbData?.items?.[0]?.volumeInfo;
        if (vol?.title) {
          const authors = Array.isArray(vol.authors) ? vol.authors.join(', ') : '';
          return NextResponse.json({
            found: true,
            source: 'upcitemdb',
            barcode: code,
            name: authors ? `${vol.title} — ${authors}` : vol.title,
            brand: vol.publisher || authors || 'Book',
            unit: vol.pageCount ? `${vol.pageCount} pages` : '1 book',
            categoryHint: 'Books & Stationery',
            description: vol.description?.slice(0, 180) || `${vol.title} (ISBN: ${code})`,
            imageUrl: vol.imageLinks?.thumbnail?.replace('http://', 'https://') || '',
            price: null,
            mrp: null,
          } satisfies BarcodeLookupResult);
        }
      }
    } catch {
      // Continue to Open Library
    }

    try {
      const olRes = await fetch(
        `https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(code)}&format=json&jscmd=data`,
        { next: { revalidate: 3600 } }
      );
      if (olRes.ok) {
        const olData = await olRes.json();
        const book = olData?.[`ISBN:${code}`];
        if (book?.title) {
          const authors = Array.isArray(book.authors) ? book.authors.map((a: any) => a.name).join(', ') : '';
          return NextResponse.json({
            found: true,
            source: 'upcitemdb',
            barcode: code,
            name: authors ? `${book.title} — ${authors}` : book.title,
            brand: book.publishers?.[0]?.name || authors || 'Book',
            unit: book.number_of_pages ? `${book.number_of_pages} pages` : '1 book',
            categoryHint: 'Books & Stationery',
            description: `${book.title} (ISBN: ${code})`,
            imageUrl: book.cover?.medium || book.cover?.small || '',
            price: null,
            mrp: null,
          } satisfies BarcodeLookupResult);
        }
      }
    } catch {
      // Continue to UPCitemdb
    }
  }

  // 5. Query UPCitemdb Trial API (fallback for general retail barcodes + price hints)
  try {
    const upcRes = await fetch(
      `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`,
      { next: { revalidate: 3600 } }
    );
    if (upcRes.ok) {
      const upcData = await upcRes.json();
      const item = upcData?.items?.[0];
      if (item?.title) {
        const mrp = item.highest_recorded_price ? Number(item.highest_recorded_price) : null;
        const price = item.lowest_recorded_price ? Number(item.lowest_recorded_price) : mrp;
        return NextResponse.json({
          found: true,
          source: 'upcitemdb',
          barcode: code,
          name: item.title,
          brand: item.brand || '',
          unit: item.size || item.weight || '1 unit',
          categoryHint: item.category || '',
          description: item.description?.slice(0, 180) || `${item.title} (Barcode: ${code})`,
          imageUrl: item.images?.[0] || '',
          price,
          mrp,
        } satisfies BarcodeLookupResult);
      }
    }
  } catch {
    // Fallback to not found
  }

  return NextResponse.json({
    found: false,
    source: 'none',
    barcode: code,
    name: '',
    brand: '',
    unit: '1 unit',
    categoryHint: '',
    description: `Barcode: ${code}`,
    imageUrl: '',
    price: null,
    mrp: null,
  } satisfies BarcodeLookupResult);
}
