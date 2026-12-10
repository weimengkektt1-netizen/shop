import { useEffect, useMemo, useState } from 'react';
import { Edit3, FolderTree, Image as ImageIcon, Plus, Search, Trash2, X } from 'lucide-react';
import {
  deleteCategoryAdmin,
  fetchAllCategoriesAdmin,
  saveCategoryAdmin,
} from '../../services/adminService.js';

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({
    parent_id: '',
    name: '',
    slug: '',
    image_url: '',
    sort_order: 10,
    is_active: true,
  });
  const [saving, setSaving] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [editForm, setEditForm] = useState({
    parent_id: '',
    name: '',
    slug: '',
    image_url: '',
    sort_order: 10,
    is_active: true,
  });
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [notice, setNotice] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchAllCategoriesAdmin();
      setCategories(list);
    } catch (err) {
      setError(err.message || '加载分类列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const topCategories = categories.filter((c) => !c.parent_id);
  const nameById = new Map(categories.map((c) => [c.id, c.name]));
  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => {
      const parentName = c.parent_id ? nameById.get(c.parent_id) || '' : '';
      return [c.name, c.slug, parentName].join(' ').toLowerCase().includes(q);
    });
  }, [categories, search]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await saveCategoryAdmin(form);
      setNotice(`已添加分类“${form.name.trim()}”。`);
      setForm({ parent_id: '', name: '', slug: '', image_url: '', sort_order: 10, is_active: true });
      await load();
    } catch (err) {
      setError(err.message || '添加分类失败');
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (cat) => {
    setEditingCategory(cat);
    setEditForm({
      id: cat.id,
      parent_id: cat.parent_id || '',
      name: cat.name || '',
      slug: cat.slug || '',
      image_url: cat.image_url || '',
      sort_order: cat.sort_order ?? 0,
      is_active: cat.is_active !== false,
    });
    setModalError('');
    setError('');
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingCategory) return;
    setUpdating(true);
    setModalError('');
    setError('');
    setNotice('');
    try {
      await saveCategoryAdmin({
        ...editForm,
        id: editingCategory.id,
      });
      setNotice(`分类“${editForm.name.trim()}”已更新。`);
      setEditingCategory(null);
      await load();
    } catch (err) {
      setModalError(err.message || '保存分类修改失败');
    } finally {
      setUpdating(false);
    }
  };

  const handleToggleActive = async (cat) => {
    setError('');
    setNotice('');
    try {
      await saveCategoryAdmin({ ...cat, is_active: !cat.is_active });
      setNotice(`分类“${cat.name}”已${!cat.is_active ? '设为展示中' : '隐藏'}。`);
      await load();
    } catch (err) {
      setError(err.message || '更新分类状态失败');
    }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`确定删除分类“${name}”吗？`)) return;
    setError('');
    setNotice('');
    try {
      await deleteCategoryAdmin(id);
      setNotice(`已删除分类“${name}”。`);
      await load();
    } catch (err) {
      setError(err.message || '删除分类失败');
    }
  };

  const editingHasChildren = editingCategory
    ? categories.some((c) => c.parent_id === editingCategory.id)
    : false;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <FolderTree className="w-5 h-5 text-brand-500" /> 多级商品分类管理
        </h2>
        <p className="text-xs text-slate-500">支持配置一级主分类及二级细分子类目、编辑名称/Slug/封面图、排序与展示状态</p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
          {notice}
        </div>
      )}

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
          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> {saving ? '添加中...' : '添加分类'}
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-card">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-semibold text-slate-600">
            共 {categories.length} 个分类（当前显示 {filteredCategories.length} 个）
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索分类名称或 Slug..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
            />
          </div>
        </div>
        {loading ? (
          <div className="h-44 animate-pulse bg-slate-50" />
        ) : (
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
            {filteredCategories.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                  暂无匹配的商品分类
                </td>
              </tr>
            ) : (
              filteredCategories.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3 font-semibold text-slate-900">
                  <div className="flex items-center gap-2.5">
                    {c.image_url ? (
                      <img
                        src={c.image_url}
                        alt=""
                        className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 text-slate-400 flex items-center justify-center shrink-0">
                        <ImageIcon className="w-4 h-4" />
                      </div>
                    )}
                    {c.parent_id ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="text-slate-400">└ {nameById.get(c.parent_id) || '主分类'} /</span>
                        <span>{c.name}</span>
                      </span>
                    ) : (
                      <span>{c.name}</span>
                    )}
                  </div>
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
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(c)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> 编辑
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(c.id, c.name)}
                      title="删除分类"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 font-semibold"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> 删除
                    </button>
                  </div>
                </td>
              </tr>
            )))}
          </tbody>
        </table>
        )}
      </div>

      {/* Edit Category Modal */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-lg p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                编辑商品分类 · {editingCategory.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCategory(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                {modalError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">所属上级分类</label>
                <select
                  value={editForm.parent_id}
                  disabled={editingHasChildren}
                  onChange={(e) => setEditForm({ ...editForm, parent_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white disabled:bg-slate-50 disabled:text-slate-400"
                >
                  <option value="">作为一级主分类</option>
                  {topCategories
                    .filter((c) => c.id !== editingCategory.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        子属于：{c.name}
                      </option>
                    ))}
                </select>
                {editingHasChildren && (
                  <p className="text-[11px] text-amber-600 mt-1">
                    该一级分类下已有子分类，不能将其调整为二级分类。
                  </p>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">分类名称 *</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">URL Slug *</label>
                <input
                  type="text"
                  required
                  value={editForm.slug}
                  onChange={(e) => setEditForm({ ...editForm, slug: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">排序权重</label>
                <input
                  type="number"
                  value={editForm.sort_order}
                  onChange={(e) => setEditForm({ ...editForm, sort_order: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">展示状态</label>
                <select
                  value={editForm.is_active ? 'active' : 'hidden'}
                  onChange={(e) =>
                    setEditForm({ ...editForm, is_active: e.target.value === 'active' })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="active">展示中（前台可见）</option>
                  <option value="hidden">已隐藏（前台不显示）</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">封面图 URL</label>
                <input
                  type="url"
                  value={editForm.image_url}
                  onChange={(e) => setEditForm({ ...editForm, image_url: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
                {editForm.image_url?.trim() && (
                  <div className="mt-2 flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 border border-slate-200">
                    <img
                      src={editForm.image_url.trim()}
                      alt=""
                      className="w-10 h-10 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                    />
                    <span className="text-[11px] text-slate-500 truncate">
                      当前封面预览
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingCategory(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={updating}
                className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold disabled:opacity-50"
              >
                {updating ? '保存中...' : '保存修改'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
