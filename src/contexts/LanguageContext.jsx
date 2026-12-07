import { createContext, useContext, useState } from 'react';

const DICT = {
  zh: {
    brand: '大马优品 · MYYouPin',
    allProducts: '全部商品',
    categories: '商品分类',
    searchPlaceholder: '搜索大马好物、品牌商家、白咖啡、数码家电...',
    cart: '购物车',
    login: '登录',
    register: '注册',
    dashboard: '管理后台',
    logout: '退出',
    support: '联系客服',
    flashSale: '限时闪购专区',
    featuredProducts: '精选好物推荐',
    featuredStores: '热门严选店铺',
    vouchersSection: '领券中心 · 优惠好礼',
    recentViewed: '最近浏览商品',
  },
  en: {
    brand: 'MYYouPin Marketplace',
    allProducts: 'All Products',
    categories: 'Categories',
    searchPlaceholder: 'Search Malaysian deals, brands, white coffee, electronics...',
    cart: 'Cart',
    login: 'Sign In',
    register: 'Register',
    dashboard: 'Dashboard',
    logout: 'Sign Out',
    support: 'Support',
    flashSale: 'Flash Sale Deals',
    featuredProducts: 'Featured Products',
    featuredStores: 'Popular Certified Stores',
    vouchersSection: 'Voucher Center',
    recentViewed: 'Recently Viewed',
  },
  ms: {
    brand: 'MYYouPin Malaysia',
    allProducts: 'Semua Produk',
    categories: 'Kategori',
    searchPlaceholder: 'Cari barangan Malaysia, kedai rasmi, kopi putih, elektronik...',
    cart: 'Troli',
    login: 'Log Masuk',
    register: 'Daftar',
    dashboard: 'Papan Pemuka',
    logout: 'Log Keluar',
    support: 'Khidmat Pelanggan',
    flashSale: 'Jualan Kilat',
    featuredProducts: 'Produk Pilihan',
    featuredStores: 'Kedai Disyorkan',
    vouchersSection: 'Pusat Baucar',
    recentViewed: 'Baru Dilihat',
  },
};

const LanguageContext = createContext({
  lang: 'zh',
  setLang: () => {},
  t: (k) => DICT.zh[k] || k,
});

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = localStorage.getItem('myyoupin_lang_v1');
      return saved && DICT[saved] ? saved : 'zh';
    } catch {
      return 'zh';
    }
  });

  const setLang = (next) => {
    const valid = DICT[next] ? next : 'zh';
    setLangState(valid);
    try {
      localStorage.setItem('myyoupin_lang_v1', valid);
    } catch {
      // ignore storage quota
    }
  };

  const t = (key) => DICT[lang]?.[key] ?? DICT.zh[key] ?? key;

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
