import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowUpDown, Check, Copy, Edit3, Eye, FileSpreadsheet, Layers, Package, Plus, Search, ShoppingCart, Shuffle, Store, Trash2, Upload, Wallet, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { supabase } from '../../lib/supabase.js';
import { fetchActiveCategories } from '../../services/catalogService.js';
import { fetchMyWallet } from '../../services/walletService.js';
import { uploadProductMediaFile } from '../../services/merchantService.js';
import {
  deleteSourcingProduct,
  downloadSourcingImportTemplateCSV,
  fetchActiveMerchantsForSourcingProxy,
  fetchSourcingProducts,
  importSourcingProductsFromCSV,
  purchaseSourcingProducts,
  readSelectedProxyMerchantId,
  saveSourcingProduct,
  writeSelectedProxyMerchantId,
} from '../../services/sourcingService.js';
import {
  clearCloudSourcingCart,
  loadAndSyncSourcingCart,
  removeCloudSourcingCartItem,
  upsertCloudSourcingCartItem,
} from '../../services/sourcingCartService.js';
import {
  CART_VARIANT_SEPARATOR,
  SOURCING_CART_UPDATED_EVENT,
  getSourcingCartCount,
  getSourcingCartScopeKey,
  getVariantCartKey,
  notifySourcingCartUpdated,
  parseSourcingCartKey,
  readSourcingCart,
  writeSourcingCart,
} from '../../lib/sourcingCart.js';
import { formatMYR } from '../../lib/formatters.js';
import { getCategoryLabel, getDescendantCategoryIds } from '../../lib/categoryUtils.js';
import { ROLES } from '../../lib/constants.js';
import { SOURCING_SORT_OPTIONS, sortSourcingProducts } from '../../lib/sourcingSort.js';
import {
  buildVariantSku,
  getNextAutoVariantSku,
  removeVariantWithSkuSync,
  syncVariantSkusOnBaseChange,
} from '../../lib/sourcingSku.js';
import ProxyMerchantSelector from '../../components/sourcing/ProxyMerchantSelector.jsx';

const SOURCING_PAGE_SIZE = 24;

const EMPTY_FORM = {
  name: '',
  category_id: '',
  sku: '',
  description: '',
  original_price_myr: '',
  suggested_sale_price_myr: '',
  stock_qty: 0,
  low_stock_threshold: 10,
  weight_grams: 500,
  video_url: '',
  specs_json: [],
  status: 'active',
};

function createEmptyVariant(sku = '') {
  return {
    option_name: '规格',
    option_value: '',
    sku,
    original_price_myr: '',
    suggested_sale_price_myr: '',
    image_url: '',
  };
}

function getImage(product) {
  const images = [...(product.sourcing_product_images || [])].sort((a, b) => {
    if (a.is_primary && !b.is_primary) return -1;
    if (!a.is_primary && b.is_primary) return 1;
    return (a.sort_order ?? 99) - (b.sort_order ?? 99);
  });
  return images[0]?.image_url || '';
}

export default function SourcingCatalogPage() {
  const { user, role } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const isSuperAdmin = role === ROLES.SUPER_ADMIN;
  const isStaff = isSuperAdmin || role === ROLES.AGENT_ADMIN;
  const isMerchant = role === ROLES.MERCHANT;
  const canPurchase = isMerchant || isSuperAdmin;
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [proxyMerchants, setProxyMerchants] = useState([]);
  const [targetMerchantId, setTargetMerchantId] = useState(
    () => searchParams.get('merchantId') || readSelectedProxyMerchantId() || ''
  );
  const cartScopeKey = getSourcingCartScopeKey(isSuperAdmin, targetMerchantId);
  const cartStorageKeyId = isSuperAdmin
    ? user?.id && targetMerchantId
      ? `${user.id}__merchant_${targetMerchantId}`
      : ''
    : user?.id || '';
  const [cart, setCart] = useState(() => readSourcingCart(cartStorageKeyId));
  const [recentlyAddedKey, setRecentlyAddedKey] = useState('');
  const [cartHighlighted, setCartHighlighted] = useState(false);
  const cartSectionRef = useRef(null);
  const recentTimerRef = useRef(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState('price_asc');
  const [shuffleSeed, setShuffleSeed] = useState(() => Math.floor(Date.now() % 1000000) || 1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [variants, setVariants] = useState([createEmptyVariant()]);
  const [selectedVariants, setSelectedVariants] = useState({});
  const [imageUrls, setImageUrls] = useState(['']);
  const [uploadingVariantIndex, setUploadingVariantIndex] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const purchaseRequestId = useRef(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [productList, categoryList, walletData, merchantList] = await Promise.all([
        fetchSourcingProducts({ includeInactive: isStaff }),
        fetchActiveCategories(),
        isMerchant ? fetchMyWallet(user.id) : Promise.resolve(null),
        isSuperAdmin ? fetchActiveMerchantsForSourcingProxy() : Promise.resolve([]),
      ]);
      setProducts(productList);
      setCategories(categoryList);
      setWallet(walletData);
      if (isSuperAdmin) {
        setProxyMerchants(merchantList);
        const paramMerchantId = searchParams.get('merchantId') || '';
        setTargetMerchantId((prev) => {
          const preferred = paramMerchantId || prev || readSelectedProxyMerchantId();
          if (preferred && merchantList.some((m) => m.id === preferred)) {
            writeSelectedProxyMerchantId(preferred);
            return preferred;
          }
          const fallback = merchantList[0]?.id || '';
          writeSelectedProxyMerchantId(fallback);
          return fallback;
        });
      }
    } catch (loadError) {
      setError(loadError.message || '选品库加载失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [isStaff, isSuperAdmin, isMerchant, user?.id]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    const paramMerchantId = searchParams.get('merchantId') || '';
    if (paramMerchantId && paramMerchantId !== targetMerchantId) {
      setTargetMerchantId(paramMerchantId);
      writeSelectedProxyMerchantId(paramMerchantId);
      purchaseRequestId.current = null;
    }
  }, [isSuperAdmin, searchParams]);

  const selectedProxyMerchant = useMemo(
    () => (isSuperAdmin ? proxyMerchants.find((m) => m.id === targetMerchantId) || null : null),
    [isSuperAdmin, proxyMerchants, targetMerchantId]
  );

  const effectiveWallet = isSuperAdmin ? selectedProxyMerchant?.wallet || null : wallet;

  // Sync sourcing cart from cloud DB (with legacy localStorage migration & multi-device realtime)
  useEffect(() => {
    if (!canPurchase || !user?.id || !cartStorageKeyId) {
      setCart({});
      return;
    }
    let cancelled = false;
    const syncCart = () => {
      loadAndSyncSourcingCart({
        userId: user.id,
        scopeKey: cartScopeKey,
        storageKeyId: cartStorageKeyId,
      })
        .then((synced) => {
          if (!cancelled) setCart(synced);
        })
        .catch(() => {});
    };

    setCart(readSourcingCart(cartStorageKeyId));
    syncCart();

    const handleStorage = () => {
      if (!cancelled) {
        setCart(readSourcingCart(cartStorageKeyId));
      }
    };
    window.addEventListener('storage', handleStorage);

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel(`sourcing-cart-catalog-${user.id}-${cartScopeKey}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'sourcing_cart_items',
            filter: `user_id=eq.${user.id}`,
          },
          () => {
            syncCart();
          }
        )
        .subscribe();
    }

    return () => {
      cancelled = true;
      window.removeEventListener('storage', handleStorage);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [canPurchase, user?.id, cartScopeKey, cartStorageKeyId]);

  const scrollToCartSection = () => {
    if (cartSectionRef.current) {
      cartSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setCartHighlighted(true);
      setTimeout(() => setCartHighlighted(false), 1800);
    }
  };

  useEffect(() => {
    if (!canPurchase) return;
    if (searchParams.get('cart') === '1' || location.hash === '#sourcing-cart') {
      const timer = setTimeout(() => {
        scrollToCartSection();
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [canPurchase, searchParams, location.hash]);

  useEffect(() => {
    return () => {
      if (recentTimerRef.current) clearTimeout(recentTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (loading) return;
    setCart((current) => {
      let changed = false;
      const next = {};
      Object.entries(current).forEach(([key, quantity]) => {
        if (key.includes(CART_VARIANT_SEPARATOR)) {
          next[key] = (next[key] || 0) + quantity;
          return;
        }
        const product = products.find((item) => item.id === key);
        const variant = product?.sourcing_product_variants?.find((item) => item.is_active);
        if (!variant) {
          next[key] = (next[key] || 0) + quantity;
          return;
        }
        const variantKey = getVariantCartKey(product.id, variant.id);
        next[variantKey] = (next[variantKey] || 0) + quantity;
        changed = true;
        if (user?.id) {
          upsertCloudSourcingCartItem(
            user.id,
            cartScopeKey,
            product.id,
            variant.id,
            next[variantKey]
          ).catch(() => {});
        }
      });
      if (changed && cartStorageKeyId) {
        writeSourcingCart(cartStorageKeyId, next);
        notifySourcingCartUpdated({ count: getSourcingCartCount(next), scopeKey: cartScopeKey });
      }
      return changed ? next : current;
    });
  }, [loading, products, user?.id, cartScopeKey, cartStorageKeyId]);

  useEffect(() => {
    setSelectedVariants((current) =>
      Object.fromEntries(
        products.map((product) => {
          const available = (product.sourcing_product_variants || []).filter(
            (variant) => variant.is_active
          );
          const selected = available.find((variant) => variant.id === current[product.id]);
          return [product.id, selected?.id || available[0]?.id || ''];
        })
      )
    );
  }, [products]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    const allowedCategoryIds =
      categoryFilter !== 'all' ? getDescendantCategoryIds(categoryFilter, categories) : null;
    const matched = products.filter((product) => {
      if (allowedCategoryIds && !allowedCategoryIds.has(product.category_id)) return false;
      if (!query) return true;
      return (
        product.name.toLowerCase().includes(query) ||
        (product.sku || '').toLowerCase().includes(query) ||
        (product.sourcing_product_variants || []).some((variant) =>
          (variant.sku || '').toLowerCase().includes(query)
        ) ||
        (product.categories?.name || '').toLowerCase().includes(query)
      );
    });
    return sortSourcingProducts(matched, sortBy, shuffleSeed);
  }, [products, categories, search, categoryFilter, sortBy, shuffleSeed]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / SOURCING_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * SOURCING_PAGE_SIZE;
    return filteredProducts.slice(start, start + SOURCING_PAGE_SIZE);
  }, [filteredProducts, currentPage]);

  useEffect(() => {
    setPage(1);
  }, [search, categoryFilter, sortBy, shuffleSeed]);

  const handleSortChange = (nextSort) => {
    setSortBy(nextSort);
    if (nextSort === 'random') {
      setShuffleSeed((prev) => prev + 1);
    }
  };

  const handleRandomShuffle = () => {
    setSortBy('random');
    setShuffleSeed((prev) => prev + 1);
  };

  const cartRows = useMemo(
    () => Object.entries(cart).map(([cartKey, quantity]) => {
      const separatorIndex = cartKey.indexOf(CART_VARIANT_SEPARATOR);
      const productId = separatorIndex < 0 ? cartKey : cartKey.slice(0, separatorIndex);
      const variantId = separatorIndex < 0
        ? ''
        : cartKey.slice(separatorIndex + CART_VARIANT_SEPARATOR.length);
      const product = products.find((item) => item.id === productId) || null;
      const availableVariants = (product?.sourcing_product_variants || []).filter(
        (variant) => variant.is_active
      );
      const variant = variantId
        ? availableVariants.find((item) => item.id === variantId) || null
        : availableVariants[0] || null;
      return { cartKey, product, productId, variant, quantity };
    }),
    [cart, products]
  );
  const cartTotal = cartRows.reduce(
    (total, row) =>
      total + Number(row.variant?.original_price_myr || 0) * row.quantity,
    0
  );
  const cartCount = cartRows.reduce((total, row) => total + row.quantity, 0);
  const unavailableCartItems = cartRows.some((row) => !row.product || !row.variant);

  const openNewProductForm = () => {
    setEditingProductId('');
    setForm({ ...EMPTY_FORM, category_id: categories[0]?.id || '' });
    setVariants([createEmptyVariant()]);
    setImageUrls(['']);
    setError('');
    setEditorOpen(true);
  };

  const openEditProductForm = (product) => {
    setEditingProductId(product.id);
    setForm({
      ...EMPTY_FORM,
      ...product,
      category_id: product.category_id || '',
    });
    const activeVariants = (product.sourcing_product_variants || [])
      .filter((variant) => variant.is_active)
      .map((variant) => ({
        ...variant,
        original_price_myr: String(variant.original_price_myr),
        suggested_sale_price_myr: String(variant.suggested_sale_price_myr),
      }));
    setVariants(activeVariants.length > 0 ? activeVariants : [createEmptyVariant()]);
    const urls = [...(product.sourcing_product_images || [])]
      .sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99))
      .map((image) => image.image_url);
    setImageUrls(urls.length > 0 ? urls : ['']);
    setError('');
    setEditorOpen(true);
  };

  useEffect(() => {
    const editId = searchParams.get('edit');
    if (!isStaff || !editId || loading || products.length === 0) return;
    const target = products.find((item) => item.id === editId);
    if (target) {
      openEditProductForm(target);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('edit');
      setSearchParams(nextParams, { replace: true });
    }
  }, [isStaff, loading, products, searchParams, setSearchParams]);

  const handleUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file || !user?.id) return;
    setUploading(true);
    setError('');
    try {
      const imageUrl = await uploadProductMediaFile(user.id, file);
      setImageUrls((current) => [...current.filter(Boolean), imageUrl]);
    } catch (uploadError) {
      setError(uploadError.message || '图片上传失败，请确认图片格式及 Storage 权限');
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  };

  const handleVideoUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file || !user?.id) return;
    setUploadingVideo(true);
    setError('');
    try {
      const videoUrl = await uploadProductMediaFile(user.id, file, { allowVideo: true });
      setForm((current) => ({ ...current, video_url: videoUrl }));
    } catch (uploadError) {
      setError(uploadError.message || '视频上传失败（仅支持 MP4/WebM）');
    } finally {
      setUploadingVideo(false);
      event.target.value = '';
    }
  };

  const handleVariantImageUpload = async (index, event) => {
    const file = event.target.files?.[0];
    if (!file || !user?.id) return;
    setUploadingVariantIndex(index);
    setError('');
    try {
      const imageUrl = await uploadProductMediaFile(user.id, file);
      setVariants((current) =>
        current.map((variant, variantIndex) =>
          variantIndex === index ? { ...variant, image_url: imageUrl } : variant
        )
      );
    } catch (uploadError) {
      setError(uploadError.message || '规格图片上传失败，请确认图片格式及 Storage 权限');
    } finally {
      setUploadingVariantIndex(null);
      event.target.value = '';
    }
  };

  const handleImportSourcingCSV = async (event) => {
    const file = event.target.files?.[0];
    if (!file || !isStaff) return;
    setImportingCsv(true);
    setError('');
    setNotice('');
    try {
      const text = await file.text();
      const res = await importSourcingProductsFromCSV(text, categories);
      setNotice(
        `CSV 批量导入成功：共导入 ${res.importedCount} 件选品商品（${res.variantCount} 个规格），默认无限供货。`
      );
      await load();
    } catch (importErr) {
      setError(importErr.message || '选品库 CSV 批量导入失败');
    } finally {
      setImportingCsv(false);
      event.target.value = '';
    }
  };

  const copyFirstVariantPricesTo = (targetIndex) => {
    setVariants((current) => {
      const first = current[0];
      if (!first) return current;
      return current.map((item, itemIndex) =>
        itemIndex === targetIndex
          ? {
              ...item,
              original_price_myr: first.original_price_myr,
              suggested_sale_price_myr: first.suggested_sale_price_myr,
            }
          : item
      );
    });
  };

  const copyFirstVariantPricesToAll = () => {
    setVariants((current) => {
      const first = current[0];
      if (!first) return current;
      return current.map((item, itemIndex) =>
        itemIndex === 0
          ? item
          : {
              ...item,
              original_price_myr: first.original_price_myr,
              suggested_sale_price_myr: first.suggested_sale_price_myr,
            }
      );
    });
  };

  const handleSaveProduct = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await saveSourcingProduct(
        { ...form, id: editingProductId || undefined },
        imageUrls,
        variants
      );
      setEditorOpen(false);
      setNotice(editingProductId ? '选品商品已更新。' : '选品商品已发布。');
      await load();
    } catch (saveError) {
      setError(saveError.message || '保存选品商品失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (product) => {
    if (!product?.id || !isStaff) return;
    if (
      !window.confirm(
        `确定要从选品库删除「${product.name}」吗？\n删除后将从选品库永久移除，不会影响商家此前已采购上架的店铺商品与历史进货记录。`
      )
    ) {
      return;
    }
    setDeletingId(product.id);
    setError('');
    setNotice('');
    try {
      await deleteSourcingProduct(product.id);
      setProducts((current) => current.filter((item) => item.id !== product.id));
      if (editingProductId === product.id) {
        setEditorOpen(false);
        setEditingProductId('');
      }
      setNotice(`已从选品库删除「${product.name}」。`);
    } catch (deleteError) {
      setError(deleteError.message || '删除选品商品失败，请稍后重试');
    } finally {
      setDeletingId('');
    }
  };

  const addToCart = (product, variant) => {
    setError('');
    setNotice('');
    if (isSuperAdmin && !selectedProxyMerchant) {
      setError('请先在上方选择要代为进货的商家店铺');
      return;
    }
    if (!variant) {
      setError('请先选择商品规格');
      return;
    }
    const cartKey = getVariantCartKey(product.id, variant.id);
    setCart((current) => {
      const nextQty = Math.min(99999, Number(current[cartKey] || 0) + 1);
      const next = { ...current, [cartKey]: nextQty };
      if (cartStorageKeyId) {
        writeSourcingCart(cartStorageKeyId, next);
      }
      notifySourcingCartUpdated({ count: getSourcingCartCount(next), scopeKey: cartScopeKey });
      if (user?.id) {
        upsertCloudSourcingCartItem(user.id, cartScopeKey, product.id, variant.id, nextQty).catch(
          () => {}
        );
      }
      return next;
    });
    setRecentlyAddedKey(cartKey);
    if (recentTimerRef.current) clearTimeout(recentTimerRef.current);
    recentTimerRef.current = setTimeout(() => setRecentlyAddedKey(''), 1500);
  };

  const changeCartQuantity = (cartKey, quantity) => {
    const { productId, variantId } = parseSourcingCartKey(cartKey);
    setCart((current) => {
      const next = { ...current };
      if (!Number.isInteger(quantity) || quantity <= 0) {
        delete next[cartKey];
        if (user?.id && productId && variantId) {
          removeCloudSourcingCartItem(user.id, cartScopeKey, productId, variantId).catch(() => {});
        }
      } else {
        const clamped = Math.min(quantity, 99999);
        next[cartKey] = clamped;
        if (user?.id && productId && variantId) {
          upsertCloudSourcingCartItem(user.id, cartScopeKey, productId, variantId, clamped).catch(
            () => {}
          );
        }
      }
      if (cartStorageKeyId) {
        writeSourcingCart(cartStorageKeyId, next);
      }
      notifySourcingCartUpdated({ count: getSourcingCartCount(next), scopeKey: cartScopeKey });
      return next;
    });
  };

  const removeFromCart = (cartKey) => {
    const { productId, variantId } = parseSourcingCartKey(cartKey);
    setCart((current) => {
      const next = { ...current };
      delete next[cartKey];
      if (cartStorageKeyId) {
        writeSourcingCart(cartStorageKeyId, next);
      }
      notifySourcingCartUpdated({ count: getSourcingCartCount(next), scopeKey: cartScopeKey });
      if (user?.id && productId && variantId) {
        removeCloudSourcingCartItem(user.id, cartScopeKey, productId, variantId).catch(() => {});
      }
      return next;
    });
  };

  const handlePurchase = async () => {
    if (cartRows.length === 0 || unavailableCartItems || purchasing) return;
    if (isSuperAdmin && !selectedProxyMerchant) {
      setError('请先选择要代为进货的目标商家店铺');
      return;
    }
    const confirmText = isSuperAdmin
      ? `确认以网站总管理身份代商家「${selectedProxyMerchant.store_name}」从该商家的进货充值钱包扣除 ${formatMYR(cartTotal)} 采购这些商品，并自动上架同步到其店铺库存吗？`
      : `将从平台钱包扣除 ${formatMYR(cartTotal)} 购买这些商品并加入你的店铺库存。是否继续？`;
    const confirmed = window.confirm(confirmText);
    if (!confirmed) return;

    setPurchasing(true);
    setError('');
    setNotice('');
    try {
      purchaseRequestId.current ||= crypto.randomUUID();
      const result = await purchaseSourcingProducts(
        cartRows.map(({ product, variant, quantity }) => ({
          product_id: product.id,
          variant_id: variant.id,
          quantity,
          expected_unit_price_myr: Number(variant.original_price_myr),
        })),
        purchaseRequestId.current,
        isSuperAdmin ? selectedProxyMerchant.id : null
      );
      purchaseRequestId.current = null;
      setCart({});
      if (cartStorageKeyId) {
        writeSourcingCart(cartStorageKeyId, {});
      }
      notifySourcingCartUpdated({ count: 0, scopeKey: cartScopeKey });
      if (user?.id) {
        clearCloudSourcingCart(user.id, cartScopeKey).catch(() => {});
      }
      setNotice(
        isSuperAdmin
          ? `已代商家「${result.store_name || selectedProxyMerchant.store_name}」进货成功！单号 ${result.order_number}，扣除商家进货钱包 ${formatMYR(result.total_myr)}，剩余余额 ${formatMYR(result.balance_myr)}，商品与库存已自动上架到该店铺。`
          : `进货成功，单号 ${result.order_number}，扣款 ${formatMYR(result.total_myr)}，钱包余额 ${formatMYR(result.balance_myr)}。商品已加入店铺。`
      );
      await load();
    } catch (purchaseError) {
      if (purchaseError.code) purchaseRequestId.current = null;
      setError(purchaseError.message || '进货失败，平台钱包未完成扣款');
    } finally {
      setPurchasing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-2.5 sm:px-4 py-3 sm:py-6 space-y-3 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Package className="w-4 h-4 text-brand-500" />
            MYYouPin 商家供货中心
          </div>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">选品库</h1>
            <p className="mt-1 text-sm text-slate-500">
            商家仅可使用「进货充值钱包」在选品库买进商品，购买成功后商品和库存会自动加入你的店铺（与可提现的卖货收益钱包独立计算）。
          </p>
        </div>
        {isMerchant && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <Wallet className="w-5 h-5 text-brand-600" />
            <div>
              <div className="text-[11px] text-slate-500">进货充值钱包（选品库专用 · 不可提现）</div>
              <div className="text-base font-bold text-brand-600">
                {formatMYR(wallet?.balance_myr || 0)}
              </div>
              <div className="text-[10px] text-emerald-700 font-medium">
                可提现卖货收益：{formatMYR(wallet?.earnings_balance_myr || 0)}（独立核算）
              </div>
            </div>
            <Link
              to="/merchant/wallet"
              className="ml-1 rounded-lg bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-100"
            >
              去充值进货钱包
            </Link>
          </div>
        )}
        {isStaff && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={downloadSourcingImportTemplateCSV}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileSpreadsheet className="w-4 h-4" /> 下载选品模板
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Upload className="w-4 h-4" />
              {importingCsv ? 'CSV 导入中...' : 'CSV 批量导入'}
              <input
                type="file"
                accept=".csv,text/csv"
                disabled={importingCsv}
                onChange={handleImportSourcingCSV}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={openNewProductForm}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-600"
            >
              <Plus className="w-4 h-4" /> 发布选品商品
            </button>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <span className="font-bold">进货规则：</span>
        选品库进货仅限使用「进货充值钱包」余额（不可提现），不与「可提现卖货收益钱包」混用，也不支持银行卡、FPX 或货到付款。商品购买成功后会以建议销售价自动上架到你的店铺。
      </div>

      {isSuperAdmin && (
        <section className="rounded-2xl border border-brand-200 bg-brand-50/50 p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-brand-500 text-white flex items-center justify-center shrink-0">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">网站总管理 · 代卖家选品库进货</h2>
                <p className="text-xs text-slate-600">
                  选择目标商家店铺后，可直接为其加入进货车或下单采购，扣款从该商家的「进货充值钱包」扣除并自动同步到其店铺库存
                </p>
              </div>
            </div>
            <Link
              to="/admin/merchants"
              className="rounded-xl border border-brand-200 bg-white px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50"
            >
              去商家管理调账 / 充值
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-6">
              <ProxyMerchantSelector
                merchants={proxyMerchants}
                value={targetMerchantId}
                onChange={(nextId) => {
                  setTargetMerchantId(nextId);
                  writeSelectedProxyMerchantId(nextId);
                  purchaseRequestId.current = null;
                  const nextParams = new URLSearchParams(searchParams);
                  if (nextId) nextParams.set('merchantId', nextId);
                  else nextParams.delete('merchantId');
                  setSearchParams(nextParams, { replace: true });
                }}
              />
            </div>
            {selectedProxyMerchant && (
              <div className="md:col-span-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
                <div>
                  <div className="text-slate-500">当前目标店铺进货充值钱包</div>
                  <div className="text-base font-extrabold text-brand-600">
                    {formatMYR(effectiveWallet?.balance_myr || 0)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500">可提现卖货收益（独立核算）</div>
                  <div className="font-bold text-emerald-700">
                    {formatMYR(effectiveWallet?.earnings_balance_myr || 0)}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {editorOpen && isStaff && (
        <form
          onSubmit={handleSaveProduct}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              {editingProductId ? '编辑选品商品' : '发布选品商品'}
            </h2>
            <button type="button" onClick={() => setEditorOpen(false)} aria-label="关闭">
              <X className="h-5 w-5 text-slate-500" />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className="mb-1 block text-xs font-semibold text-slate-700">商品名称 *</span>
              <input
                required
                maxLength={160}
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-700">商品分类</span>
              <select
                value={form.category_id}
                onChange={(event) => setForm({ ...form, category_id: event.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
              >
                <option value="">未分类</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {getCategoryLabel(category, categories)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-700">商品编码 (SKU)</span>
              <input
                value={form.sku || ''}
                onChange={(event) => {
                  const prevBaseSku = form.sku || '';
                  const nextBaseSku = event.target.value;
                  setForm({ ...form, sku: nextBaseSku });
                  setVariants((current) =>
                    syncVariantSkusOnBaseChange(current, prevBaseSku, nextBaseSku)
                  );
                }}
                placeholder="例如：Office-0015（下方规格自动生成 A、B、C...）"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <div className="sm:col-span-2 rounded-xl bg-brand-50 px-4 py-3 text-xs text-brand-800">
              进货价和建议销售价按下方每个规格分别设置；当前共 {variants.length} 个规格（选品库默认无限供货，无需填写库存）。
            </div>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-700">商品重量 (克)</span>
              <input
                type="number"
                min="0"
                step="1"
                value={form.weight_grams}
                onChange={(event) => setForm({ ...form, weight_grams: event.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-700">低库存预警线</span>
              <input
                type="number"
                min="0"
                step="1"
                value={form.low_stock_threshold}
                onChange={(event) => setForm({ ...form, low_stock_threshold: event.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-700">上架状态</span>
              <select
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
              >
                <option value="active">立即上架到选品库</option>
                <option value="draft">保存为草稿</option>
                <option value="archived">暂时下架</option>
              </select>
            </label>
            <label className="sm:col-span-2">
              <span className="mb-1 block text-xs font-semibold text-slate-700">商品描述</span>
              <textarea
                rows={4}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="sm:col-span-2">
              <span className="mb-1 block text-xs font-semibold text-slate-700">商品视频链接（选填）</span>
              <div className="flex flex-wrap gap-2">
                <input
                  type="url"
                  value={form.video_url || ''}
                  onChange={(event) => setForm({ ...form, video_url: event.target.value })}
                  className="min-w-[220px] flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingVideo ? '上传中...' : '上传视频'}
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    onChange={handleVideoUpload}
                    disabled={uploadingVideo}
                    className="hidden"
                  />
                </label>
              </div>
            </label>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">商品参数规格</span>
              <button
                type="button"
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    specs_json: [...(current.specs_json || []), { label: '', value: '' }],
                  }))
                }
                className="text-xs font-semibold text-brand-600 hover:underline"
              >
                + 添加参数
              </button>
            </div>
            {(form.specs_json || []).map((spec, index) => (
              <div key={index} className="grid grid-cols-5 gap-2">
                <input
                  value={spec.label}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      specs_json: current.specs_json.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, label: event.target.value } : item
                      ),
                    }))
                  }
                  placeholder="参数名"
                  className="col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  value={spec.value}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      specs_json: current.specs_json.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, value: event.target.value } : item
                      ),
                    }))
                  }
                  placeholder="参数值"
                  className="col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setForm((current) => ({
                      ...current,
                      specs_json: current.specs_json.filter((_, itemIndex) => itemIndex !== index),
                    }))
                  }
                  className="text-xs font-semibold text-rose-600"
                >
                  移除
                </button>
              </div>
            ))}
          </div>

          <section className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
                  <Layers className="h-4 w-4 text-brand-500" />
                  商品规格与价格
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  每行一个可购买规格，例如「颜色：红色」或「尺码：XL」；可单独设置进货价、建议售价和图片，无需填写库存（无限供货）。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {variants.length > 1 && (
                  <button
                    type="button"
                    disabled={
                      !String(variants[0]?.original_price_myr || '').trim() &&
                      !String(variants[0]?.suggested_sale_price_myr || '').trim()
                    }
                    onClick={copyFirstVariantPricesToAll}
                    title="将规格 #1 的进货价与建议销售价批量填入其余所有规格"
                    className="inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Copy className="h-3.5 w-3.5" /> 全部套用规格 #1 价格
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setVariants((current) => [
                      ...current,
                      createEmptyVariant(getNextAutoVariantSku(form.sku, current)),
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" /> 添加规格
                </button>
              </div>
            </div>

            {variants.map((variant, index) => (
              <div
                key={variant.id || `new-${index}`}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">规格 #{index + 1}</span>
                  <div className="flex items-center gap-1.5">
                    {index > 0 && (
                      <button
                        type="button"
                        disabled={
                          !String(variants[0]?.original_price_myr || '').trim() &&
                          !String(variants[0]?.suggested_sale_price_myr || '').trim()
                        }
                        onClick={() => copyFirstVariantPricesTo(index)}
                        title="自动填入与规格 #1 相同的进货价和建议销售价"
                        className="inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Copy className="h-3 w-3" /> 同规格 #1 价格
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setVariants((current) => removeVariantWithSkuSync(current, index, form.sku))
                      }
                      disabled={variants.length <= 1}
                      className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                      aria-label={`移除规格 ${index + 1}`}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <label>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">规格名称</span>
                    <input
                      required
                      maxLength={60}
                      value={variant.option_name || ''}
                      onChange={(event) =>
                        setVariants((current) => current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, option_name: event.target.value } : item
                        ))
                      }
                      placeholder="例如：颜色"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  </label>
                  <label>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">规格选项</span>
                    <input
                      required
                      maxLength={100}
                      value={variant.option_value || ''}
                      onChange={(event) =>
                        setVariants((current) => current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, option_value: event.target.value } : item
                        ))
                      }
                      placeholder="例如：红色 / XL"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  </label>
                  <label>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">规格 SKU（自动生成，可改）</span>
                    <input
                      value={variant.sku || ''}
                      onChange={(event) =>
                        setVariants((current) => current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, sku: event.target.value } : item
                        ))
                      }
                      placeholder={buildVariantSku(form.sku, index) || '例如：Office-0015A'}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono"
                    />
                  </label>
                  <label>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">每件进货价 (RM)</span>
                    <input
                      type="number"
                      required
                      min="0.01"
                      step="0.01"
                      value={variant.original_price_myr}
                      onChange={(event) =>
                        setVariants((current) => current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, original_price_myr: event.target.value } : item
                        ))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  </label>
                  <label>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">每件建议销售价 (RM)</span>
                    <input
                      type="number"
                      required
                      min={Number(variant.original_price_myr) || '0.01'}
                      step="0.01"
                      value={variant.suggested_sale_price_myr}
                      onChange={(event) =>
                        setVariants((current) => current.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, suggested_sale_price_myr: event.target.value }
                            : item
                        ))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {variant.image_url && (
                    <img
                      src={variant.image_url}
                      alt={`${variant.option_name}: ${variant.option_value}`}
                      className="h-14 w-14 rounded-lg border border-slate-200 bg-white object-cover"
                    />
                  )}
                  <input
                    type="url"
                    value={variant.image_url || ''}
                    onChange={(event) =>
                      setVariants((current) => current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, image_url: event.target.value } : item
                      ))
                    }
                    placeholder="该规格图片 URL（选填）"
                    className="min-w-[220px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingVariantIndex === index ? '上传中...' : '上传规格图片'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(event) => handleVariantImageUpload(index, event)}
                      disabled={uploadingVariantIndex !== null}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            ))}
          </section>

          <div className="space-y-2 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">商品图片（第一张为主图）</span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200">
                <Upload className="h-3.5 w-3.5" /> {uploading ? '上传中...' : '上传图片'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUpload}
                  disabled={uploading}
                  className="hidden"
                />
              </label>
            </div>
            {imageUrls.map((imageUrl, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  type="url"
                  value={imageUrl}
                  placeholder={`图片 URL #${index + 1}`}
                  onChange={(event) =>
                    setImageUrls((current) =>
                      current.map((item, itemIndex) => itemIndex === index ? event.target.value : item)
                    )
                  }
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
                {imageUrls.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setImageUrls((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                    aria-label="移除图片"
                    className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() => setImageUrls((current) => [...current, ''])}
              className="text-xs font-semibold text-brand-600 hover:text-brand-700"
            >
              + 添加图片链接
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
            <div>
              {editingProductId && (
                <button
                  type="button"
                  disabled={deletingId === editingProductId}
                  onClick={() => {
                    const target = products.find((p) => p.id === editingProductId) || {
                      id: editingProductId,
                      name: form.name || '该选品商品',
                    };
                    handleDeleteProduct(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  {deletingId === editingProductId ? '删除中...' : '删除此选品'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving || uploading || uploadingVideo || uploadingVariantIndex !== null}
                className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
              >
                {saving ? '保存中...' : '保存选品商品'}
              </button>
            </div>
          </div>
        </form>
      )}

      {canPurchase && (
        <section
          id="sourcing-cart"
          ref={cartSectionRef}
          className={`scroll-mt-24 rounded-2xl border bg-white p-4 shadow-sm transition ${
            cartHighlighted
              ? 'border-brand-500 ring-2 ring-brand-500/30'
              : 'border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-bold text-slate-900">
                <ShoppingCart className="h-4 w-4 text-brand-600" />
                {isSuperAdmin
                  ? `代商家进货车${selectedProxyMerchant ? ` · ${selectedProxyMerchant.store_name}` : ''} (${cartCount})`
                  : `我的进货车 (${cartCount})`}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {isSuperAdmin
                  ? '按进货原价从所选商家的进货充值钱包扣费 · 商品与库存将自动同步到该商家店铺'
                  : '按进货原价计费 · 商品会自动同步到店铺商品与库存'}
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">进货合计</div>
              <div className="text-lg font-extrabold text-brand-600">{formatMYR(cartTotal)}</div>
            </div>
          </div>
          {cartRows.length > 0 ? (
            <div className="mt-4 space-y-2">
              {cartRows.map(({ product, variant, cartKey, quantity }) => {
                const itemSku = variant?.sku?.trim() || product?.sku?.trim() || '';
                return (
                <div key={cartKey} className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3">
                  {variant?.image_url && (
                    <img
                      src={variant.image_url}
                      alt={`${variant.option_name}: ${variant.option_value}`}
                      className="h-12 w-12 rounded-lg object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    {product ? (
                      <Link
                        to={`/sourcing/${product.id}`}
                        className="block truncate text-sm font-semibold text-slate-800 hover:text-brand-600"
                      >
                        {product.name}
                      </Link>
                    ) : (
                      <div className="truncate text-sm font-semibold text-slate-800">
                        商品已下架或不存在
                      </div>
                    )}
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      <span>
                        {variant
                          ? `${variant.option_name}: ${variant.option_value} · ${formatMYR(variant.original_price_myr)} / 件`
                          : '规格已下架或不存在，请移除此商品后再结账'}
                      </span>
                      {itemSku && (
                        <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          SKU: {itemSku}
                        </span>
                      )}
                    </div>
                  </div>
                  {product && variant ? (
                    <input
                      type="number"
                      min="1"
                      max={99999}
                      value={quantity}
                      aria-label={`${product.name} ${variant.option_value} 进货数量`}
                      onChange={(event) =>
                        changeCartQuantity(cartKey, Number(event.target.value))
                      }
                      className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-sm"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => removeFromCart(cartKey)}
                      className="text-xs font-semibold text-rose-600"
                    >
                      移除
                    </button>
                  )}
                  <div className="w-24 text-right text-sm font-bold text-slate-800">
                    {variant ? formatMYR(Number(variant.original_price_myr) * quantity) : '—'}
                  </div>
                  {product && (
                    <button
                      type="button"
                      onClick={() => removeFromCart(cartKey)}
                      aria-label={`移除${product.name}规格`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                );
              })}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="text-xs text-slate-500">
                  {isSuperAdmin
                    ? `${selectedProxyMerchant?.store_name || '目标商家'} 进货充值钱包余额：${formatMYR(effectiveWallet?.balance_myr || 0)}（仅限选品库采购）`
                    : `进货充值钱包余额：${formatMYR(effectiveWallet?.balance_myr || 0)}（仅限选品库采购）`}
                </span>
                <button
                  type="button"
                  onClick={handlePurchase}
                  disabled={
                    purchasing ||
                    cartRows.length === 0 ||
                    unavailableCartItems ||
                    cartTotal <= 0 ||
                    (isSuperAdmin && !selectedProxyMerchant) ||
                    Number(effectiveWallet?.balance_myr || 0) < cartTotal
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Wallet className="h-4 w-4" />
                  {purchasing
                    ? '进货钱包支付中...'
                    : isSuperAdmin
                      ? `代商家采购 ${formatMYR(cartTotal)}`
                      : `用进货钱包采购 ${formatMYR(cartTotal)}`}
                </button>
              </div>
              {Number(effectiveWallet?.balance_myr || 0) < cartTotal && (
                <p className="text-right text-xs text-rose-600">
                  {isSuperAdmin
                    ? `目标商家「${selectedProxyMerchant?.store_name || ''}」进货充值钱包余额不足，请先前往「商家管理」为其进货钱包调账充值后再代为进货。`
                    : '进货充值钱包余额不足，请先充值进货钱包后再购买（卖货收益钱包与进货钱包独立，不可混用）。'}
                </p>
              )}
            </div>
          ) : (
            <p className="mt-3 rounded-xl bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">
              进货车还是空的，选择商品后可在这里确认数量和钱包支付。
            </p>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索商品名称或 SKU"
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm"
          />
        </label>
        <select
          value={categoryFilter}
          onChange={(event) => setCategoryFilter(event.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
        >
          <option value="all">全部分类</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {getCategoryLabel(category, categories)}
            </option>
          ))}
        </select>
        <div className="relative inline-flex items-center">
          <ArrowUpDown className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
          <select
            aria-label="选品排序方式"
            value={sortBy}
            onChange={(event) => handleSortChange(event.target.value)}
            className="rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm font-medium text-slate-700"
          >
            {SOURCING_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={handleRandomShuffle}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition ${
            sortBy === 'random'
              ? 'border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Shuffle className="h-4 w-4" />
          随机换一批
        </button>
        <button
          type="button"
          onClick={load}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
        >
          刷新
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="h-56 sm:h-72 animate-pulse rounded-xl sm:rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : filteredProducts.length > 0 ? (
        <div className="space-y-3 sm:space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              共 <strong>{filteredProducts.length}</strong> 件供货商品 · 第{' '}
              <strong>{currentPage}</strong> / {totalPages} 页
            </span>
            {totalPages > 1 && (
              <span>每页展示 {SOURCING_PAGE_SIZE} 件</span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
            {paginatedProducts.map((product) => {
            const productVariants = (product.sourcing_product_variants || []).filter(
              (variant) => variant.is_active
            );
            const selectedVariant =
              productVariants.find((variant) => variant.id === selectedVariants[product.id]) ||
              productVariants[0] ||
              null;
            const imageUrl = selectedVariant?.image_url || getImage(product);
            const originalPrice = Number(
              selectedVariant?.original_price_myr ?? product.original_price_myr
            );
            const suggestedPrice = Number(
              selectedVariant?.suggested_sale_price_myr ?? product.suggested_sale_price_myr
            );
            const noVariant = !selectedVariant;
            const margin = suggestedPrice - originalPrice;
            const displaySku = selectedVariant?.sku?.trim() || product.sku?.trim() || '';
            return (
              <article key={product.id} className="group flex flex-col overflow-hidden rounded-xl sm:rounded-2xl border border-slate-200 bg-white shadow-sm hover:border-brand-300 hover:shadow-md transition">
                <div className="relative aspect-[4/3] sm:aspect-square bg-slate-100 overflow-hidden">
                  <Link
                    to={`/sourcing/${product.id}`}
                    className="block h-full w-full"
                    aria-label={`查看${product.name}详情`}
                  >
                    {imageUrl ? (
                      <img
                        src={imageUrl}
                        alt={selectedVariant
                          ? `${product.name} - ${selectedVariant.option_value}`
                          : product.name}
                        loading="lazy"
                        className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-slate-300">
                        <Package className="h-10 w-10 sm:h-12 sm:w-12" />
                      </div>
                    )}
                  </Link>
                  {isStaff && (
                    <div className="absolute right-1.5 top-1.5 sm:right-2 sm:top-2 flex items-center gap-1 sm:gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditProductForm(product)}
                        aria-label={`编辑${product.name}`}
                        className="inline-flex items-center gap-1 rounded-md sm:rounded-lg bg-white/95 px-1.5 py-1 sm:px-2.5 sm:py-1.5 text-[10px] sm:text-xs font-semibold text-slate-700 shadow-sm hover:bg-white"
                      >
                        <Edit3 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                        <span className="hidden sm:inline">编辑</span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === product.id}
                        onClick={() => handleDeleteProduct(product)}
                        aria-label={`删除${product.name}`}
                        className="inline-flex items-center gap-1 rounded-md sm:rounded-lg bg-rose-600/95 px-1.5 py-1 sm:px-2.5 sm:py-1.5 text-[10px] sm:text-xs font-semibold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                        <span className="hidden sm:inline">
                          {deletingId === product.id ? '删除中' : '删除'}
                        </span>
                      </button>
                    </div>
                  )}
                  {product.status !== 'active' && isStaff && (
                    <span className="absolute left-1.5 top-1.5 sm:left-2 sm:top-2 rounded-md sm:rounded-lg bg-slate-900/80 px-1.5 py-0.5 sm:px-2 sm:py-1 text-[10px] sm:text-[11px] font-semibold text-white">
                      {product.status === 'draft' ? '草稿' : '已下架'}
                    </span>
                  )}
                  {noVariant && (
                    <span className="absolute bottom-1.5 left-1.5 sm:bottom-2 sm:left-2 rounded-full bg-slate-900/80 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-xs font-semibold text-white">
                      暂无可售规格
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-1.5 p-2 sm:gap-3 sm:p-4">
                  <div className="min-w-0">
                    <div className="flex sm:flex-wrap items-center justify-between gap-1 sm:gap-1.5">
                      <span className="truncate text-[10px] sm:text-[11px] font-medium text-slate-400">
                        {product.categories?.name || '未分类'}
                      </span>
                      <span
                        className="max-w-[58%] sm:max-w-full shrink-0 truncate rounded bg-slate-100 px-1 py-0.5 sm:px-1.5 font-mono text-[9px] sm:text-[11px] font-semibold text-slate-600"
                        title={displaySku ? `SKU: ${displaySku}` : 'SKU: 未设置'}
                      >
                        SKU: {displaySku || '未设置'}
                      </span>
                    </div>
                    <Link
                      to={`/sourcing/${product.id}`}
                      className="mt-1 line-clamp-2 min-h-8 sm:min-h-10 text-xs sm:text-sm font-bold leading-snug text-slate-900 hover:text-brand-600 transition"
                    >
                      {product.name}
                    </Link>
                    <p className="mt-1 hidden sm:line-clamp-2 min-h-8 text-xs leading-relaxed text-slate-500">
                      {product.description || '平台精选商品，适合加入你的店铺销售。'}
                    </p>
                  </div>
                  {productVariants.length > 1 ? (
                    <label className="block">
                      <span className="mb-1 hidden sm:block text-[11px] font-semibold text-slate-600">选择商品规格</span>
                      <select
                        value={selectedVariant?.id || ''}
                        onChange={(event) =>
                          setSelectedVariants((current) => ({
                            ...current,
                            [product.id]: event.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-1.5 py-1 sm:px-2.5 sm:py-2 text-[11px] sm:text-xs"
                      >
                        {productVariants.map((variant) => (
                          <option key={variant.id} value={variant.id}>
                            {variant.option_name}: {variant.option_value}
                            {variant.sku?.trim() ? ` [${variant.sku.trim()}]` : ''} · 进货 {formatMYR(variant.original_price_myr)} · 建议 {formatMYR(variant.suggested_sale_price_myr)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : selectedVariant ? (
                    <div className="truncate rounded-lg bg-slate-50 px-2 py-1 sm:px-3 sm:py-2 text-[10px] sm:text-xs font-semibold text-slate-600">
                      {selectedVariant.option_name}: {selectedVariant.option_value}
                    </div>
                  ) : null}
                  <div className="mt-auto rounded-lg sm:rounded-xl bg-slate-50 p-1.5 sm:p-3">
                    <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs">
                      <span className="text-slate-500">
                        <span className="sm:hidden">进货价</span>
                        <span className="hidden sm:inline">该规格进货价</span>
                      </span>
                      <span className="font-bold text-slate-900">{formatMYR(originalPrice)}</span>
                    </div>
                    <div className="mt-0.5 sm:mt-1.5 flex items-center justify-between gap-1 text-[11px] sm:text-xs">
                      <span className="text-slate-500">
                        <span className="sm:hidden">建议价</span>
                        <span className="hidden sm:inline">建议销售价</span>
                      </span>
                      <span className="font-bold text-brand-600">{formatMYR(suggestedPrice)}</span>
                    </div>
                    <div className="mt-0.5 sm:mt-1.5 flex items-center justify-between gap-1 text-[10px] sm:text-[11px]">
                      <span className="text-slate-400">
                        <span className="sm:hidden">每件可赚</span>
                        <span className="hidden sm:inline">建议价差 / 供货状态</span>
                      </span>
                      <span className="font-semibold text-emerald-700">
                        <span className="sm:hidden">+{formatMYR(margin)}</span>
                        <span className="hidden sm:inline">{formatMYR(margin)} · 现货充足</span>
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <Link
                      to={`/sourcing/${product.id}`}
                      className="inline-flex flex-1 items-center justify-center gap-1 sm:gap-1.5 rounded-lg sm:rounded-xl border border-slate-200 bg-white px-2 py-1.5 sm:px-3 sm:py-2.5 text-[11px] sm:text-xs font-semibold text-slate-700 hover:border-brand-300 hover:text-brand-600 transition"
                    >
                      <Eye className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                      <span className="sm:hidden">详情</span>
                      <span className="hidden sm:inline">查看详情</span>
                    </Link>
                    {canPurchase && (() => {
                      const activeCartKey = selectedVariant
                        ? getVariantCartKey(product.id, selectedVariant.id)
                        : '';
                      const inCartQty = activeCartKey ? Number(cart[activeCartKey] || 0) : 0;
                      const justAdded = activeCartKey && recentlyAddedKey === activeCartKey;
                      return (
                        <button
                          type="button"
                          onClick={() => addToCart(product, selectedVariant)}
                          disabled={noVariant || (isSuperAdmin && !selectedProxyMerchant)}
                          className={`inline-flex flex-1 items-center justify-center gap-1 sm:gap-1.5 rounded-lg sm:rounded-xl px-2 py-1.5 sm:px-3 sm:py-2.5 text-[11px] sm:text-xs font-semibold transition disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 ${
                            justAdded
                              ? 'bg-emerald-600 text-white'
                              : 'bg-brand-500 text-white hover:bg-brand-600'
                          }`}
                        >
                          {justAdded ? (
                            <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                          ) : (
                            <ShoppingCart className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                          )}
                          <span className="sm:hidden">
                            {noVariant
                              ? '无规格'
                              : justAdded
                                ? `已加(${inCartQty})`
                                : inCartQty > 0
                                  ? `加车(${inCartQty})`
                                  : '加车'}
                          </span>
                          <span className="hidden sm:inline">
                            {noVariant
                              ? '暂无规格'
                              : justAdded
                                ? `已加入进货车 (${inCartQty})`
                                : inCartQty > 0
                                  ? `已加进货车 (${inCartQty}) +1`
                                  : isSuperAdmin
                                    ? '代加入进货车'
                                    : '加入进货车'}
                          </span>
                        </button>
                      );
                    })()}
                  </div>
                </div>
              </article>
            );
          })}
          </div>
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                上一页
              </button>
              {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                .filter(
                  (p) =>
                    p === 1 ||
                    p === totalPages ||
                    Math.abs(p - currentPage) <= 2
                )
                .map((p, idx, arr) => (
                  <span key={p} className="inline-flex items-center gap-2">
                    {idx > 0 && p - arr[idx - 1] > 1 && (
                      <span className="text-xs text-slate-400">...</span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setPage(p);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className={`min-w-[34px] rounded-xl px-3 py-2 text-xs font-semibold transition ${
                        p === currentPage
                          ? 'bg-brand-500 text-white shadow-xs'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {p}
                    </button>
                  </span>
                ))}
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => {
                  setPage((p) => Math.min(totalPages, p + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                下一页
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-14 text-center">
          <Package className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-700">
            {isStaff ? '选品库暂无商品' : '暂时没有可进货的商品'}
          </p>
          {isStaff && (
            <p className="mt-1 text-xs text-slate-500">点击“发布选品商品”创建供商家采购的商品。</p>
          )}
        </div>
      )}
      {/* Floating Sourcing Cart Quick Bar (visible while browsing products on PC & Mobile) */}
      {canPurchase && cartCount > 0 && (
        <div className="fixed bottom-16 md:bottom-5 inset-x-3 md:inset-x-auto md:right-6 z-40">
          <div className="mx-auto max-w-md rounded-2xl bg-slate-900/95 text-white px-4 py-3 shadow-xl border border-white/10 backdrop-blur flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-white shrink-0">
                <ShoppingCart className="h-4 w-4" />
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-500 text-white text-[10px] font-extrabold flex items-center justify-center">
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">
                  {isSuperAdmin ? '代进货车' : '我的进货车'}（{cartCount} 件）
                </div>
                <div className="text-[11px] text-amber-300 font-semibold">
                  合计 {formatMYR(cartTotal)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={scrollToCartSection}
              className="px-3.5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold shrink-0 transition"
            >
              查看进货车
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
