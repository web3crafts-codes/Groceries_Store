import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export interface AdminCheckResult {
  ok: true;
  userId: string;
  email: string;
}

export async function requireAdmin(
  req: Request
): Promise<AdminCheckResult | NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !serviceKey || !anonKey) {
    return NextResponse.json(
      { error: 'Supabase server configuration missing.' },
      { status: 500 }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return NextResponse.json(
      { error: 'Admin sign-in required.' },
      { status: 401 }
    );
  }

  const authClient = createClient(url, anonKey);
  const { data: userData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !userData?.user) {
    return NextResponse.json(
      { error: 'Invalid or expired session. Please sign in again.' },
      { status: 401 }
    );
  }

  const srv = createClient(url, serviceKey, { db: { schema: 'freshmart' } });
  const { data: profile, error: profError } = await srv
    .from('profiles')
    .select('role')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profError || profile?.role !== 'admin') {
    return NextResponse.json(
      { error: 'Forbidden: Admin role required to access this backend.' },
      { status: 403 }
    );
  }

  return {
    ok: true,
    userId: userData.user.id,
    email: userData.user.email || '',
  };
}
