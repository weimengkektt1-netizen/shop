import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Store, X } from 'lucide-react';
import { formatMYR } from '../../lib/formatters.js';

export function filterProxyMerchants(merchants = [], query = '') {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return merchants;
  return merchants.filter((m) => {
    const hay = [
      m.store_name,
      m.slug,
      m.profiles?.full_name,
      m.profiles?.email,
      m.profiles?.phone,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

export default function ProxyMerchantSelector({
  merchants = [],
  value = '',
  onChange,
  compact = false,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  const selectedMerchant = useMemo(
    () => merchants.find((m) => m.id === value) || null,
    [merchants, value]
  );

  const filteredMerchants = useMemo(
    () => filterProxyMerchants(merchants, query),
    [merchants, query]
  );

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [open]);

  const handleSelect = (merchantId) => {
    onChange?.(merchantId);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label="选择代进货的目标商家店铺"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 rounded-xl border border-brand-200 bg-white text-left transition hover:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/30 ${
          compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2.5 text-sm'
        }`}
      >
        <div className="min-w-0 flex-1 flex items-center gap-2">
          <Store className="w-4 h-4 text-brand-500 shrink-0" />
          {selectedMerchant ? (
            <div className="min-w-0 flex-1 truncate">
              <span className="font-bold text-slate-900">{selectedMerchant.store_name}</span>
              <span className="ml-1.5 text-xs text-slate-500">
                ({selectedMerchant.profiles?.email || selectedMerchant.profiles?.full_name || '商家'})
              </span>
              <span className="ml-2 font-semibold text-brand-600 text-xs">
                进货钱包 {formatMYR(selectedMerchant.wallet?.balance_myr || 0)}
              </span>
            </div>
          ) : (
            <span className="text-slate-400">
              {merchants.length === 0 ? '暂无已启用的商家店铺' : '点击搜索并选择目标商家店铺...'}
            </span>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
          <div className="p-2.5 border-b border-slate-100 bg-slate-50/80 space-y-1.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setOpen(false);
                  } else if (e.key === 'Enter' && filteredMerchants.length > 0) {
                    e.preventDefault();
                    handleSelect(filteredMerchants[0].id);
                  }
                }}
                placeholder="搜索店铺名、卖家姓名、邮箱或手机号..."
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-brand-500"
              />
              {query && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => {
                    setQuery('');
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
              <span>
                {query.trim()
                  ? `匹配 ${filteredMerchants.length} / ${merchants.length} 家店铺`
                  : `共 ${merchants.length} 家已启用店铺`}
              </span>
              {filteredMerchants.length > 0 && query.trim() && (
                <span className="text-slate-400">按 Enter 快速选中首项</span>
              )}
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {filteredMerchants.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-400">
                未找到匹配「{query}」的商家店铺
              </div>
            ) : (
              filteredMerchants.map((m) => {
                const isSelected = m.id === value;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelect(m.id)}
                    className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition ${
                      isSelected ? 'bg-brand-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {m.store_name}
                        </span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-brand-600 shrink-0" />}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {m.profiles?.full_name ? `${m.profiles.full_name} · ` : ''}
                        {m.profiles?.email || '未设邮箱'}
                        {m.profiles?.phone ? ` · ${m.profiles.phone}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[11px] font-bold text-brand-600">
                        {formatMYR(m.wallet?.balance_myr || 0)}
                      </div>
                      <div className="text-[10px] text-slate-400">进货钱包</div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
