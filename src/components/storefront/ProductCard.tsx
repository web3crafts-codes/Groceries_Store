'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Product } from '@/lib/types';
import { useCart } from '@/context/CartContext';
import { useToast } from '@/context/ToastContext';
import { Plus, Minus } from 'lucide-react';

interface ProductCardProps {
  product: Product;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const { items, addToCart, updateQuantity } = useCart();
  const { showToast } = useToast();

  const cartItem = items.find(i => i.product.id === product.id);
  const currentQuantity = cartItem ? cartItem.quantity : 0;
  const isOutOfStock = product.stock_quantity <= 0;

  const discountPercent =
    product.compare_at_price && product.compare_at_price > product.price
      ? Math.round(((product.compare_at_price - product.price) / product.compare_at_price) * 100)
      : null;

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (isOutOfStock) {
      showToast('This item is currently out of stock.', 'error');
      return;
    }

    const res = addToCart(product, 1);
    if (res.success) {
      showToast(res.message || `Added ${product.name} to cart`, 'success');
    } else {
      showToast(res.message || 'Cannot add more of this item', 'error');
    }
  };

  const handleIncrement = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (currentQuantity >= product.stock_quantity) {
      showToast(`Only ${product.stock_quantity} available in stock.`, 'error');
      return;
    }

    const res = updateQuantity(product.id, currentQuantity + 1);
    if (!res.success && res.message) {
      showToast(res.message, 'error');
    }
  };

  const handleDecrement = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    updateQuantity(product.id, currentQuantity - 1);
  };

  return (
    <div className="group bg-white rounded-xl sm:rounded-2xl border border-[#E7E0D3] hover:border-[#174D24]/60 shadow-sm hover:shadow-md transition-all duration-200 flex flex-col justify-between overflow-hidden relative">
      {/* Discount Badge */}
      {discountPercent && (
        <span className="absolute top-1.5 right-1.5 z-10 bg-[#174D24] text-white font-bold text-[9px] sm:text-[10px] px-1.5 sm:px-2 py-0.5 rounded-full shadow-sm pointer-events-none">
          {discountPercent}% OFF
        </span>
      )}

      {isOutOfStock && (
        <span className="absolute top-1.5 left-1.5 z-10 bg-slate-800/90 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full pointer-events-none">
          Out
        </span>
      )}

      {/* Product Image */}
      <Link
        href={`/products/${product.slug}`}
        className="block relative aspect-square overflow-hidden bg-[#FAF7F0]/70"
      >
        <Image
          src={product.image_url}
          alt={product.name}
          fill
          className="object-cover group-hover:scale-105 transition-transform duration-300"
          sizes="(max-width: 640px) 33vw, (max-width: 1024px) 25vw, 20vw"
        />
      </Link>

      {/* Compact Card Body (fits 3 per row on phones) */}
      <div className="p-2 sm:p-3 flex flex-col flex-1 justify-between gap-1.5 sm:gap-2">
        <div>
          <Link href={`/products/${product.slug}`}>
            <h4 className="font-bold text-slate-900 text-[11px] sm:text-xs group-hover:text-[#174D24] transition-colors line-clamp-2 leading-tight min-h-[28px] sm:min-h-[32px]">
              {product.name}
            </h4>
          </Link>
          <div className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 truncate">
            {product.unit}
          </div>
        </div>

        {/* Price & Add + */}
        <div className="flex items-center justify-between gap-1 pt-0.5">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1 leading-tight">
            <span className="text-xs sm:text-sm font-extrabold text-slate-900">
              ₹{product.price.toFixed(0)}
            </span>
            {product.compare_at_price && (
              <span className="text-[9px] sm:text-[11px] text-slate-400 line-through">
                ₹{product.compare_at_price.toFixed(0)}
              </span>
            )}
          </div>

          {isOutOfStock ? (
            <button
              disabled
              className="px-2 py-1 bg-slate-100 text-slate-400 rounded-full text-[10px] font-semibold cursor-not-allowed shrink-0"
            >
              Sold
            </button>
          ) : currentQuantity > 0 ? (
            <div className="flex items-center bg-[#174D24] text-white rounded-full overflow-hidden shadow-sm shrink-0">
              <button
                type="button"
                onClick={handleDecrement}
                aria-label="Decrease quantity"
                className="px-1.5 py-1 hover:bg-[#113A1B] transition-colors"
              >
                <Minus className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              </button>
              <span className="px-1 text-[10px] sm:text-xs font-bold min-w-[14px] text-center">
                {currentQuantity}
              </span>
              <button
                type="button"
                onClick={handleIncrement}
                aria-label="Increase quantity"
                className="px-1.5 py-1 hover:bg-[#113A1B] transition-colors"
              >
                <Plus className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleAddToCart}
              className="px-2 sm:px-3 py-1 bg-[#174D24] hover:bg-[#1D5E2C] text-white rounded-full text-[10px] sm:text-xs font-bold flex items-center gap-0.5 transition-colors shadow-sm shrink-0"
            >
              <span>Add</span>
              <Plus className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
