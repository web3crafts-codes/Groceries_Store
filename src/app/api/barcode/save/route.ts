import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !serviceKey || !anonKey) {
    return NextResponse.json({ error: 'Supabase is not configured on the server.' }, { status: 500 });
  }

  // Verify caller is signed in via Supabase Auth
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return NextResponse.json({ error: 'Please sign in first to save scanned products.' }, { status: 401 });
  }

  const authClient = createClient(url, anonKey);
  const { data: userData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !userData?.user) {
    return NextResponse.json({ error: 'Invalid or expired session. Please sign in again.' }, { status: 401 });
  }

  const body = await req.json();
  const barcode = String(body.barcode || '').trim();
  const name = String(body.name || '').trim();
  const categoryId = String(body.category_id || 'cat_daily_groceries').trim();
  const unit = String(body.unit || '1 pack').trim();
  const price = Number(body.price);
  const mrp = body.compare_at_price ? Number(body.compare_at_price) : null;
  const stockQuantity = Number.isFinite(Number(body.stock_quantity)) ? Number(body.stock_quantity) : 25;
  const imageUrl =
    String(body.image_url || '').trim() ||
    'https://images.unsplash.com/photo-1542838132-92c53300491e?w=600&auto=format&fit=crop&q=80';
  const description = String(body.description || `${name} (Barcode: ${barcode})`).trim();

  if (!barcode || !name || !Number.isFinite(price) || price <= 0) {
    return NextResponse.json(
      { error: 'Barcode, product name, and a valid selling price are required.' },
      { status: 400 }
    );
  }

  const slugBase = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const slug = `${slugBase}-${barcode.slice(-6)}`;
  const id = `barcode_${barcode}`;

  const srv = createClient(url, serviceKey, { db: { schema: 'freshmart' } });

  const { data, error } = await srv
    .from('products')
    .upsert(
      {
        id,
        name,
        slug,
        category_id: categoryId,
        price,
        compare_at_price: mrp && mrp > price ? mrp : null,
        unit,
        image_url: imageUrl,
        description: description.includes(barcode) ? description : `${description} [Barcode: ${barcode}]`,
        stock_quantity: stockQuantity,
        reorder_level: 10,
        is_active: true,
        is_featured: false,
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Also mirror into shared multi-project `catalog.products` if that schema is enabled
  try {
    const catSrv = createClient(url, serviceKey, { db: { schema: 'catalog' } });
    await catSrv.from('products').upsert(
      {
        id,
        barcode,
        name,
        category_name: categoryId,
        unit,
        price,
        mrp: mrp && mrp > price ? mrp : price,
        image_url: imageUrl,
        description,
        source: 'scanner',
      },
      { onConflict: 'barcode' }
    );
  } catch {
    // Ignore if shared `catalog` schema hasn't been created/exposed yet
  }

  return NextResponse.json({ product: data });
}
