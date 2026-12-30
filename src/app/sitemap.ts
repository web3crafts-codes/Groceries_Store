import type { MetadataRoute } from 'next';
import { supabase } from '@/lib/supabase';

/**
 * Only public, indexable pages belong here. Checkout, account and admin are
 * excluded deliberately — see robots.ts.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: base, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/products`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
  ];

  if (!supabase) {
    return staticRoutes;
  }

  const [{ data: categories }, { data: products }] = await Promise.all([
    supabase.from('categories').select('id'),
    supabase.from('products').select('slug').eq('is_active', true),
  ]);

  const categoryRoutes: MetadataRoute.Sitemap = (categories ?? []).map(c => ({
    url: `${base}/products?cat=${c.id}`,
    lastModified: now,
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }));

  const productRoutes: MetadataRoute.Sitemap = (products ?? []).map(p => ({
    url: `${base}/products/${p.slug}`,
    lastModified: now,
    changeFrequency: 'weekly' as const,
    priority: 0.8,
  }));

  return [...staticRoutes, ...categoryRoutes, ...productRoutes];
}
