import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkPassword } from '@/lib/password';

export async function POST(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: 'Supabase service credentials are not configured.' },
      { status: 500 }
    );
  }

  const body = await req.json();
  const email = String(body.email || '').trim().toLowerCase();
  const fullName = String(body.fullName || '').trim();
  const phone = String(body.phone || '').trim();
  const password = String(body.password || '');

  const phoneDigits = phone.replace(/\D/g, '');
  if (!email || !fullName || phoneDigits.length < 10 || !password) {
    return NextResponse.json(
      { error: 'Full name, valid 10-digit phone number, email, and password are required.' },
      { status: 400 }
    );
  }

  const verdict = checkPassword(password, email);
  if (!verdict.valid) {
    return NextResponse.json({ error: verdict.problems[0] }, { status: 400 });
  }

  const srvAuth = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const srvDb = createClient(url, serviceKey, { db: { schema: 'freshmart' } });

  // Prevent duplicate phone registration
  const last10 = phoneDigits.slice(-10);
  const { data: existingPhone } = await srvDb
    .from('profiles')
    .select('id')
    .ilike('phone', `%${last10}%`)
    .limit(1)
    .maybeSingle();

  if (existingPhone) {
    return NextResponse.json(
      { error: 'An account with this phone number already exists. Please sign in.' },
      { status: 400 }
    );
  }

  const { data, error } = await srvAuth.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, phone },
  });

  if (error || !data.user) {
    return NextResponse.json({ error: error?.message || 'Could not create user.' }, { status: 400 });
  }

  // Persist customer profile with phone & email for orders and broadcast offers
  await srvDb.from('profiles').upsert(
    {
      id: data.user.id,
      email,
      full_name: fullName,
      phone,
      role: 'customer',
    },
    { onConflict: 'id' }
  );

  return NextResponse.json({
    user: { id: data.user.id, email: data.user.email, phone },
  });
}
