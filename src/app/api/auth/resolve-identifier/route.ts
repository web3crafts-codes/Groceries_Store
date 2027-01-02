import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 500 });
  }

  const body = await req.json();
  const identifier = String(body.identifier || '').trim();
  if (!identifier) {
    return NextResponse.json({ error: 'Email or phone number is required.' }, { status: 400 });
  }

  if (identifier.includes('@')) {
    return NextResponse.json({ email: identifier.toLowerCase() });
  }

  const digits = identifier.replace(/\D/g, '');
  if (digits.length < 10) {
    return NextResponse.json(
      { error: 'Enter a valid email address or 10-digit phone number.' },
      { status: 400 }
    );
  }

  const last10 = digits.slice(-10);
  const srv = createClient(url, serviceKey, { db: { schema: 'freshmart' } });
  const { data: profile } = await srv
    .from('profiles')
    .select('email')
    .ilike('phone', `%${last10}%`)
    .limit(1)
    .maybeSingle();

  if (!profile?.email) {
    return NextResponse.json(
      { error: 'No account found with that phone number. Try your email or contact support.' },
      { status: 404 }
    );
  }

  return NextResponse.json({ email: profile.email });
}
