import type { Metadata } from 'next';
import { supabase } from '@/lib/supabase';

/**
 * Per-product titles and descriptions fetched from Supabase.
 */
export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  if (!supabase) {
    return { title: 'FreshMart Local' };
  }

  const { data: product } = await supabase
    .from('products')
    .select('name, unit, slug, description, image_url')
    .eq('slug', params.slug)
    .maybeSingle();

  if (!product) {
    return { title: 'Product not found' };
  }

  const description =
    product.description?.slice(0, 155) ||
    `Buy ${product.name} (${product.unit}) from FreshMart Local with 30-minute delivery.`;

  return {
    title: `${product.name} — ${product.unit}`,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: `${product.name} | FreshMart Local`,
      description,
      images: product.image_url ? [{ url: product.image_url }] : undefined,
      type: 'website',
    },
  };
}

export default function ProductLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
