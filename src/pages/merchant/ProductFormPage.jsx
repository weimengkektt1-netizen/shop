import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Upload, Plus, Trash2, Video, Layers, History } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchActiveCategories } from '../../services/catalogService.js';
import { getCategoryLabel } from '../../lib/categoryUtils.js';
import {
  fetchMerchantProductById,
  saveMerchantProduct,
  uploadProductMediaFile,
} from '../../services/merchantService.js';
import {
  fetchAllProductVariantsMerchant,
  importProductLegacySalesViaRpc,
  saveProductVariantsMerchant,
} from '../../services/catalogExtrasService.js';

export default function ProductFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { user, merchantInfo } = useAuth();

  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({
    name: '',
    category_id: '',
    sku: '',
    price_myr: '',
    compare_at_price_myr: '',
    stock_qty: 20,
    low_stock_threshold: 10,
    weight_grams: 500,
    video_url: '',
    specs_json: [],
    status: 'active',
    description: '',
  });
  const [variants, setVariants] = useState([]);
  const [imageUrls, setImageUrls] = useState(['']);
  const [legacyCount, setLegacyCount] = useState('');
  const [legacyNote, setLegacyNote] = useState('原合作平台历史累计销量迁移');
  const [legacyMsg, setLegacyMsg] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(isEdit);
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchActiveCategories().then((cats) => {
      setCategories(cats);
      if (!isEdit && cats.length > 0) {
        setForm((f) => ({ ...f, category_id: f.category_id || cats[0].id }));
      }
    });
  }, [isEdit]);

  useEffect(() => {
    if (!isEdit) {
      setNotFound(true);
      setLoadingEdit(false);
      return;
    }
    if (!merchantInfo?.id) return;
    setLoadingEdit(true);
    setNotFound(false);
    Promise.all([
      fetchMerchantProductById(merchantInfo.id, id),
      fetchAllProductVariantsMerchant(id).catch(() => []),
    ])
      .then(([prod, vList]) => {
        if (!prod) {
          setNotFound(true);
          return;
        }
        setForm({
          id: prod.id,
          name: prod.name || '',
          category_id: prod.category_id || '',
          sku: prod.sku || '',
          price_myr: prod.price_myr ?? '',
          compare_at_price_myr: prod.compare_at_price_myr ?? '',
          stock_qty: prod.stock_qty ?? 0,
          low_stock_threshold: prod.low_stock_threshold ?? 10,
          weight_grams: prod.weight_grams ?? 500,
          video_url: prod.video_url || '',
          specs_json: Array.isArray(prod.specs_json) ? prod.specs_json : [],
          status: prod.status || 'active',
          description: prod.description || '',
        });
        setVariants(vList || []);
        const imgs = [...(prod.product_images || [])]
          .sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99))
          .map((i) => i.image_url);
        setImageUrls(imgs.length > 0 ? imgs : ['']);
      })
      .catch((err) => {
        setError(err.message || '加载商品信息失败');
      })
      .finally(() => setLoadingEdit(false));
  }, [isEdit, id, merchantInfo?.id]);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    setUploading(true);
    setError('');
    try {
      const publicUrl = await uploadProductMediaFile(user.id, file);
      setImageUrls((prev) => [...prev.filter(Boolean), publicUrl]);
    } catch (err) {
      setError(err.message || '图片上传失败，请确认 Storage 桶 marketplace-media 已启用。');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!isEdit || !form.id || !merchantInfo?.id || notFound) return;
    setSaving(true);
    try {
      const savedProd = await saveMerchantProduct(merchantInfo.id, form, imageUrls);
      if (savedProd?.id) {
        await saveProductVariantsMerchant(merchantInfo.id, savedProd.id, variants);
      }
      navigate('/merchant/products');
    } catch (err) {
      setError(err.message || '保存商品失败');
    } finally {
      setSaving(false);
    }
  };

  const handleVideoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    setUploading(true);
    setError('');
    try {
      const publicUrl = await uploadProductMediaFile(user.id, file, { allowVideo: true });
      setForm((f) => ({ ...f, video_url: publicUrl }));
    } catch (err) {
      setError(err.message || '视频上传失败（仅支持 MP4/WebM，最大 25MB）');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleImportLegacySales = async () => {
    if (!isEdit || !id || legacyCount === '') return;
    setError('');
    setLegacyMsg('');
    try {
      const res = await importProductLegacySalesViaRpc({
        productId: id,
        historicalCount: Number(legacyCount),
        sourceNote: legacyNote,
      });
      setLegacyMsg(`已安全导入历史展示销量基数：${res.display_sold_count}（真实成交仍为 ${res.actual_sold_count}）`);
    } catch (err) {
      setError(err.message || '历史销量导入失败');
    }
  };

  if (loadingEdit) {
    return <div className="max-w-3xl h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  if (notFound) {
    return (
      <div className="max-w-3xl bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
        <div className="text-base font-bold text-slate-900">未找到该商品或无编辑权限</div>
        <Link
          to="/merchant/products"
          className="inline-block px-4 py-2 rounded-xl bg-brand-500 text-white text-xs font-semibold"
        >
          返回商品列表
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex items-center justify-between">
        <Link
          to="/merchant/products"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" /> 返回商品列表
        </Link>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-5 text-sm"
      >
        <h2 className="text-lg font-bold text-slate-900">编辑商品信息</h2>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">商品名称 *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">所属分类 *</label>
            <select
              required
              value={form.category_id}
              onChange={(e) => setForm({ ...form, category_id: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {getCategoryLabel(c, categories)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">商品编码 (SKU)</label>
            <input
              type="text"
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              placeholder="例如：MY-SKU-001"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">售价 (RM) *</label>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={form.price_myr}
              onChange={(e) => setForm({ ...form, price_myr: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              划线原价 (RM，选填)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.compare_at_price_myr}
              onChange={(e) => setForm({ ...form, compare_at_price_myr: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">库存数量 *</label>
            <input
              type="number"
              min="0"
              required
              value={form.stock_qty}
              onChange={(e) => setForm({ ...form, stock_qty: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">低库存预警线</label>
            <input
              type="number"
              min="0"
              value={form.low_stock_threshold}
              onChange={(e) => setForm({ ...form, low_stock_threshold: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">商品重量 (克)</label>
            <input
              type="number"
              min="0"
              value={form.weight_grams}
              onChange={(e) => setForm({ ...form, weight_grams: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">上架状态</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white"
            >
              <option value="active">立即上架销售</option>
              <option value="draft">保存为草稿</option>
              <option value="archived">暂时下架</option>
            </select>
          </div>
        </div>

        {/* Product Images */}
        <div className="space-y-2.5 pt-2 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700">
              商品图片（第 1 张为主图，支持直接上传至 Supabase Storage 或填写 URL）
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {uploading ? '上传中...' : '上传本地图片'}
              <input
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                disabled={uploading}
                className="hidden"
              />
            </label>
          </div>

          {imageUrls.map((url, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                type="url"
                placeholder={`图片 URL #${idx + 1}`}
                value={url}
                onChange={(e) => {
                  const next = [...imageUrls];
                  next[idx] = e.target.value;
                  setImageUrls(next);
                }}
                className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
              />
              {imageUrls.length > 1 && (
                <button
                  type="button"
                  onClick={() => setImageUrls(imageUrls.filter((_, i) => i !== idx))}
                  className="p-2 rounded-xl text-rose-500 hover:bg-rose-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={() => setImageUrls([...imageUrls, ''])}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600"
          >
            <Plus className="w-3.5 h-3.5" /> 添加更多图片链接
          </button>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">商品详情描述</label>
          <textarea
            rows={4}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
          />
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Video className="w-4 h-4 text-brand-500" /> 商品展示视频（选填 MP4 / WebM 或 URL）
            </label>
            <label className="text-xs text-brand-600 font-semibold cursor-pointer hover:underline">
              上传本地视频
              <input type="file" accept="video/mp4,video/webm" onChange={handleVideoUpload} className="hidden" />
            </label>
          </div>
          <input
            type="url"
            value={form.video_url || ''}
            onChange={(e) => setForm({ ...form, video_url: e.target.value })}
            placeholder="https://...mp4（留空则仅显示商品图库）"
            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
          />
        </div>

        {/* Multi-variant SKUs */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-brand-500" /> 多规格 SKU 选项（颜色 / 尺码 / 容量）
              </div>
              <p className="text-[11px] text-slate-500">如商品包含多个规格与不同售价/库存，可在此添加</p>
            </div>
            <button
              type="button"
              onClick={() =>
                setVariants((v) => [
                  ...v,
                  {
                    option_name: '规格',
                    option_value: '',
                    sku: '',
                    price_myr: form.price_myr || 0,
                    stock_qty: 10,
                    weight_grams: form.weight_grams || 500,
                  },
                ])
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> 添加规格
            </button>
          </div>

          {variants.map((v, idx) => (
            <div key={idx} className="grid grid-cols-2 sm:grid-cols-6 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs">
              <input
                type="text"
                value={v.option_name}
                onChange={(e) =>
                  setVariants((list) => list.map((it, i) => (i === idx ? { ...it, option_name: e.target.value } : it)))
                }
                placeholder="属性名(如颜色)"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
              />
              <input
                type="text"
                value={v.option_value}
                onChange={(e) =>
                  setVariants((list) => list.map((it, i) => (i === idx ? { ...it, option_value: e.target.value } : it)))
                }
                placeholder="规格值(如经典原味)"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
              />
              <input
                type="text"
                value={v.sku || ''}
                onChange={(e) =>
                  setVariants((list) => list.map((it, i) => (i === idx ? { ...it, sku: e.target.value } : it)))
                }
                placeholder="SKU编码"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
              />
              <input
                type="number"
                step="0.01"
                value={v.price_myr}
                onChange={(e) =>
                  setVariants((list) => list.map((it, i) => (i === idx ? { ...it, price_myr: e.target.value } : it)))
                }
                placeholder="价格 MYR"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
              />
              <input
                type="number"
                value={v.stock_qty}
                onChange={(e) =>
                  setVariants((list) => list.map((it, i) => (i === idx ? { ...it, stock_qty: e.target.value } : it)))
                }
                placeholder="库存"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
              />
              <button
                type="button"
                onClick={() => setVariants((list) => list.filter((_, i) => i !== idx))}
                className="text-rose-600 hover:bg-rose-50 rounded-lg font-semibold"
              >
                删除
              </button>
            </div>
          ))}
        </div>

        {/* Product Specs */}
        <div className="pt-4 border-t border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">商品参数规格（材质 / 产地 / 保修等）</span>
            <button
              type="button"
              onClick={() => setForm((f) => ({ ...f, specs_json: [...(f.specs_json || []), { label: '', value: '' }] }))}
              className="text-xs font-semibold text-brand-600 hover:underline"
            >
              + 添加参数行
            </button>
          </div>
          {(form.specs_json || []).map((sp, idx) => (
            <div key={idx} className="grid grid-cols-5 gap-2 text-xs">
              <input
                type="text"
                value={sp.label}
                onChange={(e) => {
                  const next = [...form.specs_json];
                  next[idx] = { ...next[idx], label: e.target.value };
                  setForm({ ...form, specs_json: next });
                }}
                placeholder="参数名（例如 产地）"
                className="col-span-2 px-3 py-1.5 rounded-lg border border-slate-200"
              />
              <input
                type="text"
                value={sp.value}
                onChange={(e) => {
                  const next = [...form.specs_json];
                  next[idx] = { ...next[idx], value: e.target.value };
                  setForm({ ...form, specs_json: next });
                }}
                placeholder="参数值（例如 马来西亚霹雳州）"
                className="col-span-2 px-3 py-1.5 rounded-lg border border-slate-200"
              />
              <button
                type="button"
                onClick={() =>
                  setForm({ ...form, specs_json: form.specs_json.filter((_, i) => i !== idx) })
                }
                className="text-rose-500 text-xs font-semibold"
              >
                移除
              </button>
            </div>
          ))}
        </div>

        {isEdit && (
          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2 text-xs">
            <div className="font-bold text-amber-900 flex items-center gap-1.5">
              <History className="w-4 h-4" /> 外部平台历史销量安全导入（独立展示 · 严禁篡改真实订单成交数）
            </div>
            {legacyMsg && <div className="text-emerald-700 font-semibold">{legacyMsg}</div>}
            <div className="flex flex-wrap gap-2">
              <input
                type="number"
                min="0"
                value={legacyCount}
                onChange={(e) => setLegacyCount(e.target.value)}
                placeholder="历史销量数字"
                className="w-36 px-3 py-1.5 rounded-lg border border-amber-200 bg-white"
              />
              <input
                type="text"
                value={legacyNote}
                onChange={(e) => setLegacyNote(e.target.value)}
                placeholder="来源备注（如 Shopee 老店迁移）"
                className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-amber-200 bg-white"
              />
              <button
                type="button"
                onClick={handleImportLegacySales}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
              >
                导入展示基数
              </button>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
        >
          {saving ? '保存中...' : '保存修改'}
        </button>
      </form>
    </div>
  );
}
