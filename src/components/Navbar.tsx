import { Search, ShoppingCart, X } from 'lucide-react';

export type ActivePage = 'store' | 'tracking' | 'checkout' | 'admin';

interface NavbarProps {
  activePage: ActivePage;
  cartCount: number;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onNavigate: (page: ActivePage, sectionId?: string) => void;
  onOpenCart: () => void;
}

export function Navbar({
  activePage,
  cartCount,
  searchQuery,
  onSearchChange,
  onNavigate,
  onOpenCart,
}: NavbarProps) {
  const badgeText = cartCount > 99 ? '99+' : String(cartCount);

  return (
    <header className="fixed top-0 inset-x-0 z-40 bg-black text-white">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center gap-2.5 sm:gap-3">
        <div className="flex-1 min-w-0">
          <div className="relative flex items-center bg-white rounded-xl h-10 sm:h-11 px-3 sm:px-3.5 shadow-sm">
            <Search className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-slate-400 shrink-0 mr-2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                if (activePage !== 'store') {
                  onNavigate('store', 'katalog');
                }
              }}
              placeholder="Cari parfum, aroma, varian..."
              className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Hapus pencarian"
                className="p-1 text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenCart}
          aria-label="Keranjang Belanja"
          className="relative inline-flex items-center justify-center w-10 h-10 shrink-0 text-white hover:text-neutral-200 transition-colors cursor-pointer"
        >
          <ShoppingCart className="w-6 h-6 stroke-[1.9]" />
          {cartCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[22px] h-[18px] px-1.5 rounded-full bg-white text-[#ee4d2d] text-[10px] font-bold tabular-nums flex items-center justify-center shadow-sm border border-[#ee4d2d]/30 leading-none">
              {badgeText}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
