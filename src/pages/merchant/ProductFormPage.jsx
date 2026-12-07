import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Upload, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchActiveCategories } from '../../services/catalogService.js';
import {
  fetchMerchantProductById,
  saveMerchantProduct,
  uploadProductMediaFile,
} from '../../services/merchantService.js';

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
    status: 'active',
    description: '',
  });
  const [imageUrls, setImageUrls] = useState(['']);
  const [uploading, setUploading] = useState(false);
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
    if (!isEdit || !merchantInfo?.id) return;
    fetchMerchantProductById(merchantInfo.id, id).then((prod) => {
      if (!prod) return;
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
        status: prod.status || 'active',
        description: prod.description || '',
      });
      const imgs = (prod.product_images || [])
        .sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99))
        .map((i) => i.image_url);
      setImageUrls(imgs.length > 0 ? imgs : ['']);
    });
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
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!merchantInfo?.id) return;
    setSaving(true);
    try {
      await saveMerchantProduct(merchantInfo.id, form, imageUrls);
      navigate('/merchant/products');
    } catch (err) {
      setError(err.message || '保存商品失败');
    } finally {
      setSaving(false);
    }
  };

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
        <h2 className="text-lg font-bold text-slate-900">
          {isEdit ? '编辑商品信息' : '发布新商品'}
        </h2>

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
                  {c.name}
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

        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
        >
          {saving ? '保存中...' : isEdit ? '保存修改' : '发布商品'}
        </button>
      </form>
    </div>
  );
}
