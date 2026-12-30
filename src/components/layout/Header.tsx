'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useCart } from '@/context/CartContext';
import { useStore } from '@/context/StoreContext';
import { useAuth } from '@/context/AuthContext';
import { AuthModal } from '@/components/ui/AuthModal';
import { DesiKiranaLogo } from '@/components/ui/DesiKiranaLogo';
import {
  Search,
  ShoppingCart,
  MapPin,
  User,
  ChevronDown,
  Sparkles,
  Layers,
  Flame,
  Crosshair,
  Compass,
  X,
  Globe2,
  LogIn,
  ScanBarcode,
} from 'lucide-react';

export const Header: React.FC = () => {
  const router = useRouter();
  const { itemCount, openDrawer } = useCart();
  const { categories, products } = useStore();
  const { user, logout } = useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [cityName, setCityName] = useState('Pune, MH');
  const [pincode, setPincode] = useState('411038');
  const [isLocationPickerOpen, setIsLocationPickerOpen] = useState(false);
  const [isLocatingGps, setIsLocatingGps] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('freshmart_delivery_location');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.city) setCityName(parsed.city);
        if (parsed.pincode) setPincode(parsed.pincode);
      }
    } catch {
      // ignore
    }
  }, []);

  const saveDeliveryLocation = (city: string, pin: string) => {
    setCityName(city);
    setPincode(pin);
    try {
      localStorage.setItem(
        'freshmart_delivery_location',
        JSON.stringify({ city, pincode: pin })
      );
    } catch {
      // ignore
    }
    setIsLocationPickerOpen(false);
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser.');
      return;
    }
    setIsLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      () => {
        setIsLocatingGps(false);
        saveDeliveryLocation('Pune, MH (GPS)', '411038');
      },
      () => {
        setIsLocatingGps(false);
        saveDeliveryLocation('Pune, MH', '411038');
      },
      { timeout: 8000 }
    );
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSearchDropdown(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setShowUserDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const searchResults = searchQuery.trim()
    ? products
        .filter(p => {
          const matchCategory = selectedCategory === 'all' || p.category_id === selectedCategory;
          const matchText =
            p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            p.description.toLowerCase().includes(searchQuery.toLowerCase());
          return matchCategory && matchText;
        })
        .slice(0, 6)
    : [];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSearchDropdown(false);
    if (searchQuery.trim()) {
      router.push(`/products?q=${encodeURIComponent(searchQuery)}&cat=${selectedCategory}`);
    } else if (selectedCategory !== 'all') {
      router.push(`/products?cat=${selectedCategory}`);
    } else {
      router.push('/products');
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-[#174D24] text-white shadow-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3 pb-3.5 space-y-3">
          {/* Top Row: Location | Desi Kirana Logo | Account & Cart */}
          <div className="flex items-center justify-between gap-2">
            {/* Left: Location Selector */}
            <button
              type="button"
              onClick={() => setIsLocationPickerOpen(true)}
              className="flex items-center gap-1.5 text-left text-xs sm:text-sm font-medium text-white/95 hover:text-[#FACC15] transition-colors py-1 px-2 rounded-lg hover:bg-white/10 shrink-0"
              title="Change delivery location"
            >
              <MapPin className="w-4 h-4 text-[#FACC15] shrink-0" />
              <span className="truncate max-w-[110px] sm:max-w-[180px] font-semibold">
                {cityName}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-white/80 shrink-0" />
            </button>

            {/* Center: Brand Logo */}
            <Link href="/" className="shrink-0 hover:opacity-95 transition-opacity">
              <DesiKiranaLogo variant="light" />
            </Link>

            {/* Right: Account / Sign In + Cart */}
            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
              {/* User Menu / Sign In */}
              <div ref={userMenuRef} className="relative">
                {user ? (
                  <button
                    type="button"
                    onClick={() => setShowUserDropdown(prev => !prev)}
                    className="flex items-center gap-2 py-1.5 px-2 sm:px-3 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
                    aria-label="Account menu"
                  >
                    <div className="w-7 h-7 rounded-full bg-[#FACC15] text-[#174D24] flex items-center justify-center font-black text-xs overflow-hidden shrink-0">
                      {user.avatar_url ? (
                        <Image
                          src={user.avatar_url}
                          alt={user.full_name}
                          width={28}
                          height={28}
                          className="object-cover"
                        />
                      ) : (
                        user.full_name.charAt(0).toUpperCase()
                      )}
                    </div>
                    <span className="hidden md:inline text-xs font-semibold text-white truncate max-w-[90px]">
                      {user.full_name.split(' ')[0]}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-white/80 hidden sm:block" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAuthModalOpen(true)}
                    className="flex items-center gap-1.5 py-1.5 px-2.5 sm:px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
                    aria-label="Sign in"
                  >
                    <User className="w-4 h-4" />
                    <span className="hidden sm:inline">Sign In</span>
                  </button>
                )}

                {showUserDropdown && user && (
                  <div className="absolute right-0 mt-2 w-56 bg-white text-slate-900 rounded-2xl shadow-xl border border-[#E7E0D3] p-2 z-50 animate-slide-up">
                    <div className="p-2 border-b border-slate-100">
                      <div className="font-bold text-slate-900 text-sm truncate">
                        {user.full_name}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{user.email}</div>
                      <div className="mt-1">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            user.role === 'admin'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-[#174D24]'
                          }`}
                        >
                          {user.role.toUpperCase()} ACCOUNT
                        </span>
                      </div>
                    </div>
                    <div className="py-1">
                      <Link
                        href="/account"
                        onClick={() => setShowUserDropdown(false)}
                        className="flex items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-[#FAF7F0] rounded-lg font-medium"
                      >
                        <User className="w-3.5 h-3.5 text-[#174D24]" />
                        <span>My Profile & Orders</span>
                      </Link>
                      {user.role === 'admin' && (
                        <Link
                          href="/admin"
                          onClick={() => setShowUserDropdown(false)}
                          className="flex items-center gap-2 px-3 py-2 text-xs text-amber-700 font-semibold hover:bg-amber-50 rounded-lg"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                          <span>Admin Control Center</span>
                        </Link>
                      )}
                    </div>
                    <div className="pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setShowUserDropdown(false);
                          logout();
                        }}
                        className="w-full text-left px-3 py-2 text-xs text-rose-600 hover:bg-rose-50 rounded-lg font-medium"
                      >
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Cart Icon Button */}
              <Link
                href="/scan"
                aria-label="Scan product barcode"
                title="Scan Barcode / QR"
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-[#FACC15] transition-colors"
              >
                <ScanBarcode className="w-5 h-5" />
              </Link>

              <button
                type="button"
                onClick={openDrawer}
                aria-label="Open shopping cart"
                className="relative p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <ShoppingCart className="w-5 h-5" />
                {itemCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-600 text-white font-bold text-[10px] min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center border-2 border-[#174D24] shadow-sm">
                    {itemCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Search Bar Row */}
          <div ref={searchRef} className="relative max-w-4xl mx-auto">
            <form onSubmit={handleSearchSubmit} className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-4 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => {
                  setSearchQuery(e.target.value);
                  setShowSearchDropdown(true);
                }}
                onFocus={() => setShowSearchDropdown(true)}
                placeholder="Search for products..."
                className="w-full h-11 pl-11 pr-24 bg-white text-slate-900 placeholder:text-slate-400 rounded-full text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-[#FACC15]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-20 text-xs text-slate-400 hover:text-slate-600 font-medium"
                >
                  Clear
                </button>
              )}
              <button
                type="submit"
                className="absolute right-1.5 h-8 px-4 bg-[#174D24] hover:bg-[#1D5E2C] text-white text-xs font-bold rounded-full transition-colors"
              >
                Search
              </button>
            </form>

            {/* Instant Search Results Dropdown */}
            {showSearchDropdown && searchQuery.trim().length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-2 bg-white text-slate-900 rounded-2xl shadow-2xl border border-[#E7E0D3] max-h-96 overflow-y-auto z-50 divide-y divide-slate-100 animate-slide-up">
                <div className="p-2.5 bg-[#FAF7F0] text-[11px] font-semibold text-slate-600 flex justify-between items-center">
                  <span>Search Suggestions</span>
                  <span>{searchResults.length} matching products</span>
                </div>
                {searchResults.length > 0 ? (
                  searchResults.map(prod => (
                    <Link
                      key={prod.id}
                      href={`/products/${prod.slug}`}
                      onClick={() => setShowSearchDropdown(false)}
                      className="p-3 flex items-center gap-3 hover:bg-[#FAF7F0] transition-colors"
                    >
                      <div className="w-10 h-10 rounded-lg overflow-hidden relative bg-slate-100 shrink-0 border border-[#E7E0D3]">
                        <Image
                          src={prod.image_url}
                          alt={prod.name}
                          fill
                          className="object-cover"
                          sizes="40px"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-slate-800 truncate">
                          {prod.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {prod.unit} •{' '}
                          {prod.stock_quantity > 0
                            ? `${prod.stock_quantity} in stock`
                            : 'Out of stock'}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-bold text-[#174D24]">
                          ₹{prod.price.toFixed(0)}
                        </div>
                        {prod.compare_at_price && (
                          <div className="text-[11px] text-slate-400 line-through">
                            ₹{prod.compare_at_price.toFixed(0)}
                          </div>
                        )}
                      </div>
                    </Link>
                  ))
                ) : (
                  <div className="p-6 text-center text-sm text-slate-500">
                    No matching grocery items found for &quot;{searchQuery}&quot;.
                  </div>
                )}
                <div className="p-2.5 bg-[#FAF7F0] text-center">
                  <button
                    type="button"
                    onClick={handleSearchSubmit}
                    className="text-xs font-bold text-[#174D24] hover:underline"
                  >
                    View all results for &quot;{searchQuery}&quot; →
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Desktop Sub-Nav Strip */}
        <div className="bg-[#113A1B] border-t border-white/10 px-4 py-2 overflow-x-auto scrollbar-none hidden md:block">
          <div className="max-w-7xl mx-auto flex items-center gap-3 text-xs font-medium text-emerald-100 whitespace-nowrap">
            <Link
              href="/products"
              className="flex items-center gap-1.5 px-2.5 py-1 bg-white/10 hover:bg-white/20 rounded-full text-white font-semibold transition-colors"
            >
              <Layers className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>All Categories</span>
            </Link>

            <Link
              href="/products?deals=true"
              className="flex items-center gap-1 px-2.5 py-1 bg-[#FACC15] hover:bg-yellow-300 text-[#174D24] rounded-full font-bold transition-colors"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Best Deals</span>
            </Link>

            <Link
              href="/scan"
              className="flex items-center gap-1 px-2.5 py-1 bg-white/10 hover:bg-white/20 text-[#FACC15] rounded-full font-semibold transition-colors"
            >
              <ScanBarcode className="w-3.5 h-3.5" />
              <span>Scan Barcode</span>
            </Link>

            <Link
              href="/insights"
              className="flex items-center gap-1 px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-full font-semibold transition-colors"
            >
              <Globe2 className="w-3.5 h-3.5 text-emerald-300" />
              <span>Sourcing Map</span>
            </Link>

            {!user && (
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="flex items-center gap-1 px-2.5 py-1 bg-white/10 hover:bg-white/20 text-[#FACC15] rounded-full font-semibold transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Login / Register</span>
              </button>
            )}

            <div className="h-3.5 w-px bg-white/20 mx-1"></div>

            {categories.slice(0, 7).map(category => (
              <Link
                key={category.id}
                href={`/products?cat=${category.id}`}
                className="hover:text-[#FACC15] px-2 py-1 rounded-md transition-colors"
              >
                {category.name}
              </Link>
            ))}
          </div>
        </div>
      </header>

      {/* Live Location & Pincode Modal */}
      {isLocationPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full relative shadow-2xl border border-[#E7E0D3] space-y-5 animate-slide-up">
            <button
              type="button"
              onClick={() => setIsLocationPickerOpen(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 p-1.5 rounded-xl hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className="w-10 h-10 rounded-2xl bg-[#E8F0DC] text-[#174D24] flex items-center justify-center font-bold">
                <Compass className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">
                  Select Delivery Location
                </h3>
                <p className="text-xs text-slate-500">
                  Set your city or pincode for fast local delivery & pickup
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDetectGps}
              disabled={isLocatingGps}
              className="w-full py-3 px-4 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-2xl text-xs font-bold transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Crosshair className={`w-4 h-4 ${isLocatingGps ? 'animate-spin' : ''}`} />
              <span>
                {isLocatingGps
                  ? 'Detecting GPS Coordinates...'
                  : 'Detect My Live GPS Location'}
              </span>
            </button>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Or Enter 6-Digit Pincode:
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    maxLength={6}
                    value={pincode}
                    onChange={e => setPincode(e.target.value.replace(/\D/g, ''))}
                    placeholder="e.g. 411038"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#E7E0D3] font-mono text-xs font-bold focus:outline-none focus:ring-1 focus:ring-[#174D24]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => saveDeliveryLocation(cityName, pincode || '411038')}
                  className="px-5 py-2.5 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-xl text-xs font-bold"
                >
                  Apply
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Popular Delivery Hubs:
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {[
                  { city: 'Pune, MH', pin: '411038' },
                  { city: 'Mumbai, MH', pin: '400050' },
                  { city: 'Bengaluru, KA', pin: '560038' },
                  { city: 'Delhi NCR', pin: '110001' },
                  { city: 'Hyderabad, TS', pin: '500081' },
                  { city: 'Chennai, TN', pin: '600040' },
                  { city: 'Kolkata, WB', pin: '700091' },
                  { city: 'Ahmedabad, GJ', pin: '380015' },
                ].map(item => (
                  <button
                    key={item.city}
                    type="button"
                    onClick={() => saveDeliveryLocation(item.city, item.pin)}
                    className="p-2.5 rounded-xl border border-[#E7E0D3] hover:border-[#174D24] hover:bg-[#E8F0DC]/60 text-left transition-all"
                  >
                    <div className="font-bold text-slate-900 text-[11px] truncate">
                      {item.city}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">{item.pin}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Auth Modal */}
      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
    </>
  );
};
