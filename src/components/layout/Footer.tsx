'use client';

import React from 'react';
import Link from 'next/link';
import { DesiKiranaLogo } from '@/components/ui/DesiKiranaLogo';
import { ShieldCheck, Truck, RotateCcw, Clock, Phone, MapPin } from 'lucide-react';

export const Footer: React.FC = () => {
  return (
    <footer className="bg-[#174D24] text-emerald-100 pt-10 pb-8 border-t border-[#113A1B]">
      {/* 4 Value Pillars */}
      <div className="max-w-7xl mx-auto px-4 pb-10 border-b border-white/15">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#113A1B]/70 border border-white/10">
            <div className="w-10 h-10 rounded-xl bg-[#FACC15]/15 text-[#FACC15] flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-white">Fast Local Delivery</div>
              <div className="text-xs text-emerald-100/80 mt-0.5">
                Quick doorstep delivery or easy store pickup
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#113A1B]/70 border border-white/10">
            <div className="w-10 h-10 rounded-xl bg-[#FACC15]/15 text-[#FACC15] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-white">Quality Products</div>
              <div className="text-xs text-emerald-100/80 mt-0.5">
                Handpicked daily groceries, staples & personal care
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#113A1B]/70 border border-white/10">
            <div className="w-10 h-10 rounded-xl bg-[#FACC15]/15 text-[#FACC15] flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-white">Best Prices</div>
              <div className="text-xs text-emerald-100/80 mt-0.5">
                Everyday kirana savings with instant deal discounts
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#113A1B]/70 border border-white/10">
            <div className="w-10 h-10 rounded-xl bg-[#FACC15]/15 text-[#FACC15] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-white">Open 7 AM – 11 PM</div>
              <div className="text-xs text-emerald-100/80 mt-0.5">
                Order online anytime for home delivery or pickup
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Footer Links */}
      <div className="max-w-7xl mx-auto px-4 py-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
        <div className="lg:col-span-2 space-y-4">
          <Link href="/" className="inline-block">
            <DesiKiranaLogo variant="light" />
          </Link>
          <p className="text-xs text-emerald-100/80 leading-relaxed max-w-sm">
            Desi Kirana — Har Ghar Ki Dukaan. Your neighborhood grocery store for daily atta, rice, pulses, cooking oils, soaps, toothpaste, snacks, dairy, and fresh produce.
          </p>
          <div className="space-y-1.5 text-xs text-emerald-100/80 pt-1">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#FACC15] shrink-0" />
              <span>Pune, Maharashtra • Serving Local Neighborhoods</span>
            </div>
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#FACC15] shrink-0" />
              <span>Store Helpline • Open 7 AM – 11 PM Daily</span>
            </div>
          </div>
        </div>

        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-[#FACC15] mb-3">
            Shop Categories
          </div>
          <ul className="space-y-2 text-xs">
            <li>
              <Link href="/products?cat=cat_daily_groceries" className="hover:text-[#FACC15] transition-colors">
                Daily Groceries & Cooking
              </Link>
            </li>
            <li>
              <Link href="/products?cat=cat_bath_soap" className="hover:text-[#FACC15] transition-colors">
                Bath, Soaps & Body Wash
              </Link>
            </li>
            <li>
              <Link href="/products?cat=cat_oral_care" className="hover:text-[#FACC15] transition-colors">
                Oral Care & Toothpaste
              </Link>
            </li>
            <li>
              <Link href="/products?cat=cat_produce" className="hover:text-[#FACC15] transition-colors">
                Fresh Vegetables & Fruits
              </Link>
            </li>
            <li>
              <Link href="/products?cat=cat_dairy" className="hover:text-[#FACC15] transition-colors">
                Dairy & Eggs
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-[#FACC15] mb-3">
            Account & Support
          </div>
          <ul className="space-y-2 text-xs">
            <li>
              <Link href="/account" className="hover:text-[#FACC15] transition-colors">
                My Account & Orders
              </Link>
            </li>
            <li>
              <Link href="/cart" className="hover:text-[#FACC15] transition-colors">
                Shopping Cart
              </Link>
            </li>
            <li>
              <Link href="/products?deals=true" className="hover:text-[#FACC15] transition-colors">
                Best Deals & Offers
              </Link>
            </li>
            <li>
              <Link href="/insights" className="hover:text-[#FACC15] transition-colors">
                Sourcing Insights
              </Link>
            </li>
            <li>
              <Link href="/admin" className="hover:text-[#FACC15] transition-colors">
                Store Admin Portal
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 pt-6 border-t border-white/15 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-emerald-100/70">
        <span>© {new Date().getFullYear()} Desi Kirana — Har Ghar Ki Dukaan. All rights reserved.</span>
        <span>Powered by Supabase & Next.js</span>
      </div>
    </footer>
  );
};
