import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit3, Package, Plus, Search, ShoppingCart, Upload, Wallet, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchActiveCategories } from '../../services/catalogService.js';
import { fetchMyWallet } from '../../services/walletService.js';
import { uploadProductMediaFile } from '../../services/merchantService.js';
import {
  fetchSourcingProducts,
  purchaseSourcingProducts,
  saveSourcingProduct,
} from '../../services/sourcingService.js';
import { formatMYR } from '../../lib/formatters.js';
import { ROLES } from '../../lib/constants.js';

const CART_STORAGE_PREFIX = 'myyoupin_sourcing_cart_v1';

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

function readCart(userId) {
  if (!userId) return {};
  try {
    const saved = JSON.parse(localStorage.getItem(`${CART_STORAGE_PREFIX}_${userId}`) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(
      Object.entries(saved).filter(
        ([id, quantity]) => id && Number.isInteger(quantity) && quantity > 0
      )
    );
  } catch {
    return {};
  }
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
  const isStaff = role === ROLES.SUPER_ADMIN || role === ROLES.AGENT_ADMIN;
  const isMerchant = role === ROLES.MERCHANT;
  const cartStorageKey = `${CART_STORAGE_PREFIX}_${user?.id || 'unknown'}`;
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [cart, setCart] = useState(() => readCart(user?.id));
  const [cartOwnerId, setCartOwnerId] = useState(user?.id || '');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [imageUrls, setImageUrls] = useState(['']);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const purchaseRequestId = useRef(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [productList, categoryList, walletData] = await Promise.all([
        fetchSourcingProducts({ includeInactive: isStaff }),
        fetchActiveCategories(),
        isMerchant ? fetchMyWallet(user.id) : Promise.resolve(null),
      ]);
      setProducts(productList);
      setCategories(categoryList);
      setWallet(walletData);
    } catch (loadError) {
      setError(loadError.message || '选品库加载失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [isStaff, isMerchant, user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    const savedCart = readCart(user.id);
    setCart(savedCart);
    setCartOwnerId(user.id);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || cartOwnerId !== user.id) return;
    if (Object.keys(cart).length > 0) {
      localStorage.setItem(cartStorageKey, JSON.stringify(cart));
    } else {
      localStorage.removeItem(cartStorageKey);
    }
  }, [cart, cartOwnerId, cartStorageKey, user?.id]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      if (categoryFilter !== 'all' && product.category_id !== categoryFilter) return false;
      if (!query) return true;
      return (
        product.name.toLowerCase().includes(query) ||
        (product.sku || '').toLowerCase().includes(query) ||
        (product.categories?.name || '').toLowerCase().includes(query)
      );
    });
  }, [products, search, categoryFilter]);

  const cartRows = useMemo(
    () =>
      Object.entries(cart).map(([productId, quantity]) => ({
        product: products.find((item) => item.id === productId) || null,
        productId,
        quantity,
      })),
    [cart, products]
  );
  const cartTotal = cartRows.reduce(
    (total, row) =>
      total + Number(row.product?.original_price_myr || 0) * row.quantity,
    0
  );
  const cartCount = cartRows.reduce((total, row) => total + row.quantity, 0);
  const unavailableCartItems = cartRows.some((row) => !row.product);

  const openNewProductForm = () => {
    setEditingProductId('');
    setForm({ ...EMPTY_FORM, category_id: categories[0]?.id || '' });
    setImageUrls(['']);
    setError('');
    setEditorOpen(true);
  };

  const openEditProductForm = (product) => {
    setEditingProductId(product.id);
    setForm({
      ...EMPTY_FORM,
      ...product,
      original_price_myr: product.original_price_myr,
      suggested_sale_price_myr: product.suggested_sale_price_myr,
      category_id: product.category_id || '',
    });
    const urls = [...(product.sourcing_product_images || [])]
      .sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99))
      .map((image) => image.image_url);
    setImageUrls(urls.length > 0 ? urls : ['']);
    setError('');
    setEditorOpen(true);
  };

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

  const handleSaveProduct = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await saveSourcingProduct(
        { ...form, id: editingProductId || undefined },
        imageUrls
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

  const addToCart = (product) => {
    setError('');
    setNotice('');
    const currentQty = cart[product.id] || 0;
    if (currentQty >= product.stock_qty) {
      setError('进货数量不能超过选品库现有库存');
      return;
    }
    setCart({ ...cart, [product.id]: currentQty + 1 });
  };

  const changeCartQuantity = (productId, quantity, maxQuantity) => {
    setCart((current) => {
      if (!Number.isInteger(quantity) || quantity <= 0) {
        const next = { ...current };
        delete next[productId];
        return next;
      }
      return { ...current, [productId]: Math.min(quantity, maxQuantity) };
    });
  };

  const removeFromCart = (productId) => {
    setCart((current) => {
      const next = { ...current };
      delete next[productId];
      return next;
    });
  };

  const handlePurchase = async () => {
    if (cartRows.length === 0 || unavailableCartItems || purchasing) return;
    const confirmed = window.confirm(
      `将从平台钱包扣除 ${formatMYR(cartTotal)} 购买这些商品并加入你的店铺库存。是否继续？`
    );
    if (!confirmed) return;

    setPurchasing(true);
    setError('');
    setNotice('');
    try {
      purchaseRequestId.current ||= crypto.randomUUID();
      const result = await purchaseSourcingProducts(
        cartRows.map(({ product, quantity }) => ({
          product_id: product.id,
          quantity,
          expected_unit_price_myr: Number(product.original_price_myr),
        })),
        purchaseRequestId.current
      );
      purchaseRequestId.current = null;
      setCart({});
      setNotice(
        `进货成功，单号 ${result.order_number}，扣款 ${formatMYR(result.total_myr)}，钱包余额 ${formatMYR(result.balance_myr)}。商品已加入店铺。`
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
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Package className="w-4 h-4 text-brand-500" />
            MYYouPin 商家供货中心
          </div>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">选品库</h1>
          <p className="mt-1 text-sm text-slate-500">
            商家以平台钱包进货，购买成功后商品和库存会自动加入你的店铺。
          </p>
        </div>
        {isMerchant && (
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <Wallet className="w-5 h-5 text-brand-600" />
            <div>
              <div className="text-[11px] text-slate-500">平台钱包可用余额</div>
              <div className="text-base font-bold text-slate-900">
                {formatMYR(wallet?.balance_myr || 0)}
              </div>
            </div>
            <Link
              to="/merchant/wallet"
              className="ml-1 rounded-lg bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-100"
            >
              去充值
            </Link>
          </div>
        )}
        {isStaff && (
          <button
            type="button"
            onClick={openNewProductForm}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-600"
          >
            <Plus className="w-4 h-4" /> 发布选品商品
          </button>
        )}
      </div>

      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <span className="font-bold">进货规则：</span>
        进货只支持 MYYouPin 平台钱包余额，不支持银行卡、FPX 或货到付款。商品购买成功后会以建议销售价上架到你的店铺，可再到商品管理调整售价。
      </div>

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
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-700">商品编码 (SKU)</span>
              <input
                value={form.sku || ''}
                onChange={(event) => setForm({ ...form, sku: event.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-700">选品库原价 / 商家进货价 (RM) *</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={form.original_price_myr}
                onChange={(event) => setForm({ ...form, original_price_myr: event.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-700">建议销售价 (RM) *</span>
              <input
                type="number"
                min={form.original_price_myr || '0.01'}
                step="0.01"
                required
                value={form.suggested_sale_price_myr}
                onChange={(event) => setForm({ ...form, suggested_sale_price_myr: event.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-700">选品库库存 *</span>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={form.stock_qty}
                onChange={(event) => setForm({ ...form, stock_qty: event.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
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

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving || uploading || uploadingVideo}
              className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
            >
              {saving ? '保存中...' : '保存选品商品'}
            </button>
          </div>
        </form>
      )}

      {isMerchant && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-bold text-slate-900">
                <ShoppingCart className="h-4 w-4 text-brand-600" />
                我的进货车 ({cartCount})
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                按进货原价计费 · 商品会自动同步到店铺商品与库存
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">进货合计</div>
              <div className="text-lg font-extrabold text-brand-600">{formatMYR(cartTotal)}</div>
            </div>
          </div>
          {cartRows.length > 0 ? (
            <div className="mt-4 space-y-2">
              {cartRows.map(({ product, productId, quantity }) => (
                <div key={productId} className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-slate-800">
                      {product?.name || '商品已下架或不存在'}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {product ? `${formatMYR(product.original_price_myr)} / 件` : '请移除此商品后再结账'}
                    </div>
                  </div>
                  {product ? (
                    <input
                      type="number"
                      min="1"
                      max={product.stock_qty}
                      value={quantity}
                      aria-label={`${product.name}进货数量`}
                      onChange={(event) =>
                        changeCartQuantity(productId, Number(event.target.value), product.stock_qty)
                      }
                      className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-sm"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => removeFromCart(productId)}
                      className="text-xs font-semibold text-rose-600"
                    >
                      移除
                    </button>
                  )}
                  <div className="w-24 text-right text-sm font-bold text-slate-800">
                    {product ? formatMYR(Number(product.original_price_myr) * quantity) : '—'}
                  </div>
                  {product && (
                    <button
                      type="button"
                      onClick={() => removeFromCart(productId)}
                      aria-label={`移除${product.name}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="text-xs text-slate-500">
                  钱包余额：{formatMYR(wallet?.balance_myr || 0)}
                </span>
                <button
                  type="button"
                  onClick={handlePurchase}
                  disabled={purchasing || cartRows.length === 0 || unavailableCartItems || cartTotal <= 0 || Number(wallet?.balance_myr || 0) < cartTotal}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Wallet className="h-4 w-4" />
                  {purchasing ? '钱包支付中...' : `确认用钱包进货 ${formatMYR(cartTotal)}`}
                </button>
              </div>
              {Number(wallet?.balance_myr || 0) < cartTotal && (
                <p className="text-right text-xs text-rose-600">
                  钱包余额不足，请先充值后再购买。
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
            <option key={category.id} value={category.id}>{category.name}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={load}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
        >
          刷新
        </button>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="h-72 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : filteredProducts.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {filteredProducts.map((product) => {
            const imageUrl = getImage(product);
            const outOfStock = Number(product.stock_qty) <= 0;
            const margin = Number(product.suggested_sale_price_myr) - Number(product.original_price_myr);
            return (
              <article key={product.id} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="relative aspect-square bg-slate-100">
                  {imageUrl ? (
                    <img src={imageUrl} alt={product.name} loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-slate-300">
                      <Package className="h-12 w-12" />
                    </div>
                  )}
                  {isStaff && (
                    <button
                      type="button"
                      onClick={() => openEditProductForm(product)}
                      aria-label={`编辑${product.name}`}
                      className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> 编辑
                    </button>
                  )}
                  {product.status !== 'active' && isStaff && (
                    <span className="absolute left-2 top-2 rounded-lg bg-slate-900/80 px-2 py-1 text-[11px] font-semibold text-white">
                      {product.status === 'draft' ? '草稿' : '已下架'}
                    </span>
                  )}
                  {outOfStock && (
                    <span className="absolute bottom-2 left-2 rounded-full bg-slate-900/80 px-2.5 py-1 text-xs font-semibold text-white">
                      暂无库存
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-400">{product.categories?.name || '未分类'}</div>
                    <h2 className="mt-1 line-clamp-2 min-h-10 text-sm font-bold text-slate-900">{product.name}</h2>
                    <p className="mt-1 line-clamp-2 min-h-8 text-xs leading-relaxed text-slate-500">
                      {product.description || '平台精选商品，适合加入你的店铺销售。'}
                    </p>
                  </div>
                  <div className="mt-auto rounded-xl bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500">进货原价</span>
                      <span className="font-bold text-slate-900">{formatMYR(product.original_price_myr)}</span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500">建议销售价</span>
                      <span className="font-bold text-brand-600">{formatMYR(product.suggested_sale_price_myr)}</span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-400">建议价差 / 可进货</span>
                      <span className="text-emerald-700">{formatMYR(margin)} · {product.stock_qty} 件</span>
                    </div>
                  </div>
                  {isMerchant && (
                    <button
                      type="button"
                      onClick={() => addToCart(product)}
                      disabled={outOfStock}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-500 px-3 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                    >
                      <ShoppingCart className="h-4 w-4" />
                      {outOfStock ? '暂时缺货' : '加入进货车'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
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
    </div>
  );
}
