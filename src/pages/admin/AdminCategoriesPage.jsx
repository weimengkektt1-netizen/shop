import { useEffect, useState } from 'react';
import { Plus, Trash2, FolderTree } from 'lucide-react';
import {
  deleteCategoryAdmin,
  fetchAllCategoriesAdmin,
  saveCategoryAdmin,
} from '../../services/adminService.js';

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({
    parent_id: '',
    name: '',
    slug: '',
    image_url: '',
    sort_order: 10,
    is_active: true,
  });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const list = await fetchAllCategoriesAdmin();
    setCategories(list);
  };

  useEffect(() => {
    load();
  }, []);

  const topCategories = categories.filter((c) => !c.parent_id);
  const nameById = new Map(categories.map((c) => [c.id, c.name]));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveCategoryAdmin(form);
      setForm({ parent_id: '', name: '', slug: '', image_url: '', sort_order: 10, is_active: true });
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (cat) => {
    await saveCategoryAdmin({ ...cat, is_active: !cat.is_active });
    await load();
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`确定删除分类“${name}”吗？`)) return;
    await deleteCategoryAdmin(id);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <FolderTree className="w-5 h-5 text-brand-500" /> 多级商品分类管理
        </h2>
        <p className="text-xs text-slate-500">支持配置一级主分类及二级细分子类目、排序与展示状态</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card grid grid-cols-1 sm:grid-cols-6 gap-3 items-end text-xs"
      >
        <div>
          <label className="block font-semibold text-slate-700 mb-1">所属上级分类</label>
          <select
            value={form.parent_id}
            onChange={(e) => setForm({ ...form, parent_id: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
          >
            <option value="">作为一级主分类</option>
            {topCategories.map((c) => (
              <option key={c.id} value={c.id}>
                子属于：{c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">分类名称 *</label>
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="例如：智能手机 / 白咖啡"
            className="w-full px-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">URL Slug</label>
          <input
            type="text"
            value={form.slug}
            onChange={(e) => setForm({ ...form, slug: e.target.value })}
            placeholder="smartphones"
            className="w-full px-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">封面图 URL</label>
          <input
            type="url"
            value={form.image_url}
            onChange={(e) => setForm({ ...form, image_url: e.target.value })}
            placeholder="https://..."
            className="w-full px-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">排序权重</label>
          <input
            type="number"
            value={form.sort_order}
            onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold"
        >
          <Plus className="w-4 h-4" /> 添加分类
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
            <tr>
              <th className="px-4 py-3">分类名称 / 层级</th>
              <th className="px-4 py-3">Slug</th>
              <th className="px-4 py-3">排序</th>
              <th className="px-4 py-3">状态</th>
              <th className="px-4 py-3 text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {categories.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-semibold text-slate-900">
                  {c.parent_id ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="text-slate-400">└ {nameById.get(c.parent_id) || '主分类'} /</span>
                      <span>{c.name}</span>
                    </span>
                  ) : (
                    <span>{c.name}</span>
                  )}
                </td>
                <td className="px-4 py-3 font-mono text-slate-500">{c.slug}</td>
                <td className="px-4 py-3">{c.sort_order}</td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(c)}
                    className={`px-2.5 py-0.5 rounded-full font-semibold ${
                      c.is_active
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {c.is_active ? '展示中' : '已隐藏'}
                  </button>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleDelete(c.id, c.name)}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
