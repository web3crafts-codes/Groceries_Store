'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useStore } from '@/context/StoreContext';
import { ProductCard } from '@/components/storefront/ProductCard';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import {
  ArrowRight,
  Flame,
  Star,
  LayoutGrid,
  Truck,
  Store,
  CheckCircle2,
  Sparkles,
  ShoppingBasket,
} from 'lucide-react';

export default function HomePage() {
  const router = useRouter();
  const { products, categories, isLoading } = useStore();
  const [serviceMode, setServiceMode] = useState<'delivery' | 'pickup'>('delivery');

  const activeProducts = products.filter(p => p.is_active);

  // Section filters
  const dealProducts = activeProducts
    .filter(p => p.compare_at_price && p.compare_at_price > p.price)
    .slice(0, 6);

  const dailyGroceryProducts = activeProducts
    .filter(p => p.category_id === 'cat_daily_groceries' || p.category_id === 'cat_staples')
    .slice(0, 6);

  const personalCareProducts = activeProducts
    .filter(
      p =>
        p.category_id === 'cat_bath_soap' ||
        p.category_id === 'cat_oral_care' ||
        p.category_id === 'cat_personal' ||
        p.category_id === 'cat_household'
    )
    .slice(0, 6);

  const freshProduceDairy = activeProducts
    .filter(
      p =>
        p.category_id === 'cat_produce' ||
        p.category_id === 'cat_dairy' ||
        p.category_id === 'cat_bakery'
    )
    .slice(0, 6);

  const handleContinueService = () => {
    try {
      localStorage.setItem('freshmart_service_mode', serviceMode);
    } catch {
      // ignore
    }
    router.push('/products');
  };

  return (
    <div className="max-w-7xl mx-auto px-2.5 sm:px-6 py-3 sm:py-5 space-y-6 sm:space-y-9">
      {/* 1. Single-Bar Hero Banner with Full Background Image & Overlaid Text */}
      <section className="relative rounded-2xl sm:rounded-3xl overflow-hidden border border-[#E7E0D3] shadow-sm min-h-[190px] sm:min-h-[260px] lg:min-h-[300px] flex items-center bg-[#EFEBD6]">
        <Image
          src="/images/hero-banner.jpg"
          alt="Fresh daily groceries basket"
          fill
          priority
          className="object-cover object-right"
          sizes="(max-width: 768px) 100vw, 1280px"
        />
        {/* Left-to-right cream scrim so overlaid text stays crisp on any screen width */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#EFEBD6] via-[#EFEBD6]/85 to-transparent sm:via-[#EFEBD6]/70" />

        <div className="relative z-10 p-4 sm:p-8 lg:p-10 max-w-md sm:max-w-xl space-y-2 sm:space-y-3">
          <span className="inline-block px-3 py-0.5 sm:px-3.5 sm:py-1 rounded-full bg-[#174D24] text-white text-[10px] sm:text-xs font-bold tracking-wide">
            Fresh &amp; Affordable
          </span>

          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black text-slate-900 leading-[1.08] tracking-tight">
            Your Daily <br />
            Groceries, <span className="text-[#174D24]">Delivered!</span>
          </h1>

          <p className="text-[11px] sm:text-sm font-semibold text-slate-700">
            Quality Products • Best Prices • Fast Service
          </p>

          <div className="pt-1">
            <Link
              href="/products"
              className="inline-flex items-center gap-1.5 px-4 py-2 sm:px-6 sm:py-2.5 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-xs sm:text-sm font-bold shadow-md transition-all"
            >
              <span>Shop Now</span>
              <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Single-Row Horizontal Category Scroller */}
      <section>
        <div className="flex items-center gap-2.5 sm:gap-3 overflow-x-auto pb-1.5 scrollbar-none">
          {categories.map(cat => (
            <Link
              key={cat.id}
              href={`/products?cat=${cat.id}`}
              className="group shrink-0 w-[76px] sm:w-[96px] bg-[#F3EDE2] hover:bg-[#E8F0DC] border border-[#E7E0D3] rounded-2xl p-2 sm:p-3 flex flex-col items-center justify-center text-center gap-1.5 transition-all hover:shadow-sm"
            >
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/90 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <CategoryIcon icon={cat.icon} slug={cat.slug} className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <span className="text-[10px] sm:text-xs font-bold text-slate-800 line-clamp-1 w-full">
                {cat.name.split('&')[0].trim()}
              </span>
            </Link>
          ))}

          <Link
            href="/products"
            className="group shrink-0 w-[76px] sm:w-[96px] bg-[#F3EDE2] hover:bg-[#E8F0DC] border border-[#E7E0D3] rounded-2xl p-2 sm:p-3 flex flex-col items-center justify-center text-center gap-1.5 transition-all hover:shadow-sm"
          >
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/90 flex items-center justify-center text-[#174D24] group-hover:scale-105 transition-transform">
              <LayoutGrid className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <span className="text-[10px] sm:text-xs font-bold text-slate-800">All</span>
          </Link>
        </div>
      </section>

      {/* 3. Best Deals for You (3 cards per row on phones) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Flame className="w-4 h-4 sm:w-5 sm:h-5 text-orange-500 fill-orange-500" />
            <h2 className="text-base sm:text-xl font-extrabold text-slate-900 tracking-tight">
              Best Deals for You
            </h2>
          </div>
          <Link
            href="/products?deals=true"
            className="text-xs sm:text-sm font-bold text-[#174D24] hover:underline flex items-center gap-1"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </Link>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-44 sm:h-56 rounded-xl sm:rounded-2xl bg-[#F3EDE2] animate-pulse border border-[#E7E0D3]"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-4">
            {dealProducts.map(product => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      {/* 4. Choose Your Service Banner */}
      <section className="rounded-2xl sm:rounded-3xl bg-[#E8F0DC] border border-[#D4E2C1] p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3 w-full lg:w-auto">
            <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-[#174D24] text-[#FACC15] flex items-center justify-center shrink-0 shadow-sm">
              <Truck className="w-6 h-6 sm:w-8 sm:h-8" />
            </div>
            <div>
              <h3 className="text-base sm:text-xl font-black text-slate-900">
                Choose Your Service
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-600">
                Doorstep delivery or quick store pickup
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 w-full lg:w-auto flex-1 max-w-xl">
            <button
              type="button"
              onClick={() => setServiceMode('delivery')}
              className={`flex items-center justify-between gap-2 p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-white border-2 text-left transition-all ${
                serviceMode === 'delivery'
                  ? 'border-[#174D24] shadow-sm'
                  : 'border-[#E7E0D3] hover:border-[#174D24]/40'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">Home Delivery</div>
                <div className="text-[10px] text-slate-500 truncate">At your doorstep</div>
              </div>
              {serviceMode === 'delivery' ? (
                <CheckCircle2 className="w-4 h-4 text-[#174D24] shrink-0" />
              ) : (
                <span className="w-4 h-4 rounded-full border-2 border-slate-300 shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setServiceMode('pickup')}
              className={`flex items-center justify-between gap-2 p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-white border-2 text-left transition-all ${
                serviceMode === 'pickup'
                  ? 'border-[#174D24] shadow-sm'
                  : 'border-[#E7E0D3] hover:border-[#174D24]/40'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">Store Pickup</div>
                <div className="text-[10px] text-slate-500 truncate">Collect in store</div>
              </div>
              {serviceMode === 'pickup' ? (
                <CheckCircle2 className="w-4 h-4 text-[#174D24] shrink-0" />
              ) : (
                <span className="w-4 h-4 rounded-full border-2 border-slate-300 shrink-0" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={handleContinueService}
            className="w-full lg:w-auto px-6 py-2.5 sm:py-3 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-md transition-all shrink-0"
          >
            <span>Continue</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* 5. Daily Groceries, Atta, Rice & Cooking */}
      {dailyGroceryProducts.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <ShoppingBasket className="w-4 h-4 sm:w-5 sm:h-5 text-[#174D24]" />
              <h2 className="text-base sm:text-xl font-extrabold text-slate-900 tracking-tight">
                Daily Groceries, Atta &amp; Oil
              </h2>
            </div>
            <Link
              href="/products?cat=cat_daily_groceries"
              className="text-xs sm:text-sm font-bold text-[#174D24] hover:underline flex items-center gap-1"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-4">
            {dailyGroceryProducts.map(product => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* 6. Soaps, Toothpaste & Household Care */}
      {personalCareProducts.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-[#174D24]" />
              <h2 className="text-base sm:text-xl font-extrabold text-slate-900 tracking-tight">
                Soaps, Toothpaste &amp; Daily Needs
              </h2>
            </div>
            <Link
              href="/products?cat=cat_oral_care"
              className="text-xs sm:text-sm font-bold text-[#174D24] hover:underline flex items-center gap-1"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-4">
            {personalCareProducts.map(product => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* 7. Fresh Fruits, Vegetables & Dairy */}
      {freshProduceDairy.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Star className="w-4 h-4 sm:w-5 sm:h-5 text-amber-500 fill-amber-400" />
              <h2 className="text-base sm:text-xl font-extrabold text-slate-900 tracking-tight">
                Fresh Produce, Dairy &amp; Bakery
              </h2>
            </div>
            <Link
              href="/products?cat=cat_produce"
              className="text-xs sm:text-sm font-bold text-[#174D24] hover:underline flex items-center gap-1"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-4">
            {freshProduceDairy.map(product => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* 8. Popular Categories Scroller */}
      <section className="space-y-3 pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Store className="w-4 h-4 sm:w-5 sm:h-5 text-[#174D24]" />
            <h2 className="text-base sm:text-xl font-extrabold text-slate-900 tracking-tight">
              Shop by Category
            </h2>
          </div>
          <Link
            href="/products"
            className="text-xs sm:text-sm font-bold text-[#174D24] hover:underline flex items-center gap-1"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </Link>
        </div>

        <div className="flex items-stretch gap-2.5 sm:gap-3.5 overflow-x-auto pb-1.5 scrollbar-none">
          {categories.map(cat => (
            <Link
              key={cat.id}
              href={`/products?cat=${cat.id}`}
              className="group shrink-0 w-[110px] sm:w-[140px] bg-[#F3EDE2] hover:bg-[#E8F0DC] border border-[#E7E0D3] rounded-2xl p-3 flex flex-col items-center justify-center text-center gap-2 transition-all hover:shadow-sm"
            >
              <div className="w-11 h-11 rounded-xl bg-white/90 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <CategoryIcon icon={cat.icon} slug={cat.slug} className="w-6 h-6" />
              </div>
              <span className="text-xs font-bold text-slate-900 line-clamp-2 leading-tight">
                {cat.name}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
