import React, { useState } from 'react';
import { Coffee, Droplets, Egg, Package, ShoppingBag, Wheat } from 'lucide-react';

interface ProductVisualProps {
  imageUrl?: string;
  name: string;
  category: string;
  className?: string;
}

const CATEGORY_STYLES: Record<string, { bg: string; ink: string; Icon: React.FC<{ className?: string }> }> = {
  'Dairy & Eggs': { bg: 'from-[#f2f4f7] to-[#e7ecf2]', ink: 'text-[#334155]', Icon: Egg },
  Bakery: { bg: 'from-[#f6f1ea] to-[#ebe2d5]', ink: 'text-[#5c4033]', Icon: Wheat },
  'Pantry Staples': { bg: 'from-[#f3f2ee] to-[#e6e3db]', ink: 'text-[#44403c]', Icon: ShoppingBag },
  Beverages: { bg: 'from-[#eff4f7] to-[#dfe9ef]', ink: 'text-[#1e3a5f]', Icon: Droplets },
  'Coffee & Tea': { bg: 'from-[#f3efec] to-[#e5ddd6]', ink: 'text-[#4a3728]', Icon: Coffee },
  Household: { bg: 'from-[#f1f3f5] to-[#e2e7ec]', ink: 'text-[#334155]', Icon: Package },
};

export const ProductVisual: React.FC<ProductVisualProps> = ({
  imageUrl,
  name,
  category,
  className = 'w-full h-full',
}) => {
  const [failed, setFailed] = useState(false);

  if (imageUrl && !failed) {
    return (
      <img
        src={imageUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} object-cover`}
      />
    );
  }

  const style = CATEGORY_STYLES[category] || {
    bg: 'from-[#f3f4f6] to-[#e5e7eb]',
    ink: 'text-[#334155]',
    Icon: Package,
  };
  const Icon = style.Icon;

  return (
    <div
      className={`${className} bg-gradient-to-br ${style.bg} flex flex-col items-center justify-center p-6 text-center select-none`}
    >
      <Icon className={`w-10 h-10 mb-3 opacity-70 ${style.ink}`} />
      <p className={`text-xs font-medium tracking-wide ${style.ink} opacity-75 line-clamp-1`}>
        {category}
      </p>
      <p className={`text-sm font-semibold ${style.ink} mt-1 line-clamp-2 max-w-[180px]`}>
        {name}
      </p>
    </div>
  );
};
