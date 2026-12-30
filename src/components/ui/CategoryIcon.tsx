'use client';

import React from 'react';
import {
  Apple,
  Milk,
  Croissant,
  Cookie,
  Coffee,
  Wheat,
  Sparkles,
  Heart,
  Snowflake,
  ShoppingBasket,
  Droplets,
  Smile,
} from 'lucide-react';

interface CategoryIconProps {
  icon?: string;
  slug?: string;
  className?: string;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  icon = '',
  slug = '',
  className = 'w-6 h-6',
}) => {
  const key = `${icon} ${slug}`.toLowerCase();

  if (key.includes('apple') || key.includes('fruit') || key.includes('produce')) {
    return <Apple className={`${className} text-rose-600`} />;
  }
  if (key.includes('milk') || key.includes('dairy')) {
    return <Milk className={`${className} text-sky-600`} />;
  }
  if (key.includes('croissant') || key.includes('bakery') || key.includes('bread')) {
    return <Croissant className={`${className} text-amber-600`} />;
  }
  if (key.includes('cookie') || key.includes('snack')) {
    return <Cookie className={`${className} text-orange-600`} />;
  }
  if (key.includes('coffee') || key.includes('beverage') || key.includes('juice')) {
    return <Coffee className={`${className} text-amber-700`} />;
  }
  if (key.includes('wheat') || key.includes('staple') || key.includes('grain') || key.includes('grocer')) {
    return <Wheat className={`${className} text-yellow-700`} />;
  }
  if (key.includes('bath') || key.includes('soap')) {
    return <Droplets className={`${className} text-teal-600`} />;
  }
  if (key.includes('oral') || key.includes('tooth')) {
    return <Smile className={`${className} text-cyan-600`} />;
  }
  if (key.includes('household') || key.includes('clean') || key.includes('sparkle')) {
    return <Sparkles className={`${className} text-indigo-600`} />;
  }
  if (key.includes('personal') || key.includes('heart')) {
    return <Heart className={`${className} text-pink-600`} />;
  }
  if (key.includes('frozen') || key.includes('snow')) {
    return <Snowflake className={`${className} text-blue-500`} />;
  }

  return <ShoppingBasket className={`${className} text-[#174D24]`} />;
};
