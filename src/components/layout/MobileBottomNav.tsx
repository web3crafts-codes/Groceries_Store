'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, LayoutGrid, ScanBarcode, ClipboardList, User } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { AuthModal } from '@/components/ui/AuthModal';

export const MobileBottomNav: React.FC = () => {
  const pathname = usePathname();
  const { user } = useAuth();
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  // Hide on admin pages so admin sidebar/UI has full space
  if (pathname?.startsWith('/admin')) return null;

  const isHome = pathname === '/';
  const isCategories = pathname === '/products';
  const isAccount = pathname === '/account';

  return (
    <>
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E7E0D3] shadow-[0_-4px_16px_rgba(0,0,0,0.06)]"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          <Link
            href="/"
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
              isHome ? 'text-[#174D24]' : 'text-slate-500 hover:text-[#174D24]'
            }`}
          >
            <Home className={`w-5 h-5 ${isHome ? 'fill-[#174D24]/15 stroke-[2.4]' : ''}`} />
            <span>Home</span>
          </Link>

          <Link
            href="/products"
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
              isCategories ? 'text-[#174D24]' : 'text-slate-500 hover:text-[#174D24]'
            }`}
          >
            <LayoutGrid className="w-5 h-5" />
            <span>Categories</span>
          </Link>

          <Link
            href="/scan"
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
              pathname === '/scan' ? 'text-[#174D24]' : 'text-slate-500 hover:text-[#174D24]'
            }`}
          >
            <ScanBarcode className="w-5 h-5" />
            <span>Scan</span>
          </Link>

          <Link
            href="/account"
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
              isAccount ? 'text-[#174D24]' : 'text-slate-500 hover:text-[#174D24]'
            }`}
          >
            <ClipboardList className="w-5 h-5" />
            <span>Orders</span>
          </Link>

          {user ? (
            <Link
              href="/account"
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                isAccount ? 'text-[#174D24]' : 'text-slate-500 hover:text-[#174D24]'
              }`}
            >
              <User className="w-5 h-5" />
              <span>Account</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setIsAuthOpen(true)}
              className="flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#174D24] transition-colors"
            >
              <User className="w-5 h-5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </nav>

      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
    </>
  );
};
