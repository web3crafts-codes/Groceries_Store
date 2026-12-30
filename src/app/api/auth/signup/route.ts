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
  const password = String(body.password || '');

  if (!email || !fullName || !password) {
    return NextResponse.json(
      { error: 'Full name, email, and password are required.' },
      { status: 400 }
    );
  }

  const verdict = checkPassword(password, email);
  if (!verdict.valid) {
    return NextResponse.json({ error: verdict.problems[0] }, { status: 400 });
  }

  const srv = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await srv.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ user: { id: data.user?.id, email: data.user?.email } });
}
