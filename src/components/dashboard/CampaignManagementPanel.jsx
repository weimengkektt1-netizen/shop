import { useCallback, useEffect, useState } from 'react';
import {
  Megaphone,
  Plus,
  Play,
  Pause,
  Square,
  Trash2,
  Edit3,
  HeartHandshake,
  MessageSquarePlus,
  ShieldCheck,
} from 'lucide-react';
import {
  CAMPAIGN_STATUS_LABELS,
  ENTRY_TYPE_LABELS,
  addCampaignOfficialUpdate,
  deleteCampaign,
  deleteCampaignOfficialUpdate,
  fetchAllCampaignsScoped,
  fetchManageableProductsForCampaigns,
  saveCampaign,
  updateCampaignStatus,
} from '../../services/campaignService.js';
import { formatDateTimeMY, formatMYR } from '../../lib/formatters.js';

function toLocalInputValue(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

const EMPTY_FORM = {
  id: '',
  product_id: '',
  campaign_title: '',
  campaign_badge: '公益扶持',
  promo_summary: '',
  target_sales_qty: 200,
  target_participants: 150,
  charity_org_name: '',
  charity_cause: '',
  starts_at: toLocalInputValue(new Date().toISOString()),
  ends_at: '',
  status: 'active',
};

const STATUS_STYLE = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  paused: 'bg-amber-50 text-amber-700 border-amber-200',
  ended: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function CampaignManagementPanel({ isSuperAdmin = false, agentTeamInfo = null }) {
  const [campaigns, setCampaigns] = useState([]);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Official update draft per campaign
  const [updateDrafts, setUpdateDrafts] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cList, pList] = await Promise.all([
        fetchAllCampaignsScoped(),
        fetchManageableProductsForCampaigns({
          isSuperAdmin,
          agentTeamId: agentTeamInfo?.id || null,
        }),
      ]);
      setCampaigns(cList);
      setProducts(pList);
    } catch (err) {
      setError(err.message || '加载运营活动数据失败');
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, agentTeamInfo?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreateForm = () => {
    const usedIds = new Set(campaigns.map((c) => c.product_id));
    const firstAvailable = products.find((p) => !usedIds.has(p.id)) || products[0];
    setForm({
      ...EMPTY_FORM,
      product_id: firstAvailable?.id || '',
      starts_at: toLocalInputValue(new Date().toISOString()),
    });
    setShowForm(true);
  };

  const openEditForm = (c) => {
    setForm({
      id: c.id,
      product_id: c.product_id,
      campaign_title: c.campaign_title || '',
      campaign_badge: c.campaign_badge || '公益扶持',
      promo_summary: c.promo_summary || '',
      target_sales_qty: c.target_sales_qty ?? 100,
      target_participants: c.target_participants ?? 100,
      charity_org_name: c.charity_org_name || '',
      charity_cause: c.charity_cause || '',
      starts_at: toLocalInputValue(c.starts_at),
      ends_at: toLocalInputValue(c.ends_at),
      status: c.status || 'active',
    });
    setShowForm(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.product_id) {
      setError('请选择关联商品。');
      return;
    }
    if (form.ends_at && form.starts_at && new Date(form.ends_at) <= new Date(form.starts_at)) {
      setError('活动结束时间必须晚于开始时间。');
      return;
    }
    setSaving(true);
    try {
      await saveCampaign(form);
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err.message || '保存营销活动失败');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id, nextStatus) => {
    setError('');
    try {
      await updateCampaignStatus(id, nextStatus);
      await load();
    } catch (err) {
      setError(err.message || '切换活动状态失败');
    }
  };

  const handleDeleteCampaign = async (id, title) => {
    if (!window.confirm(`确定要删除运营活动“${title}”吗？`)) return;
    await deleteCampaign(id);
    await load();
  };

  const handleAddOfficialUpdate = async (campaign) => {
    const draft = updateDrafts[campaign.id] || {
      entryType: 'official_note',
      authorLabel: isSuperAdmin ? '大马优品平台运营组' : `${agentTeamInfo?.name || '区域代理运营团队'}`,
      content: '',
    };
    if (!draft.content?.trim() || !draft.authorLabel?.trim()) return;
    setError('');
    try {
      await addCampaignOfficialUpdate({
        campaignId: campaign.id,
        productId: campaign.product_id,
        entryType: draft.entryType,
        authorLabel: draft.authorLabel,
        content: draft.content,
      });
      setUpdateDrafts({
        ...updateDrafts,
        [campaign.id]: { ...draft, content: '' },
      });
      await load();
    } catch (err) {
      setError(err.message || '发布官方宣传/机构反馈失败');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-brand-500" />
            {isSuperAdmin ? '全平台商品营销与公益运营系统' : '团队商家营销与公益运营管理'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isSuperAdmin
              ? '超级管理员可管理全站商品营销活动目标、官方宣传与授权公益机构反馈'
              : `代理管理员仅可管理本团队（${agentTeamInfo?.name || '-'}）旗下商家的运营活动`}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" /> 新建运营活动
        </button>
      </div>

      <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-start gap-2.5 text-xs text-emerald-900">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <span>
          <strong>数据严格分离规则：</strong>
          此处设置的「活动目标销量」「活动目标参与人数」「官方宣传留言」与「公益机构反馈」均为独立运营展示数据，绝不会篡改真实订单销量（<code className="font-mono">sold_count</code>）或伪造真实买家评价（<code className="font-mono">product_reviews</code>）。
        </span>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-4 text-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {form.id ? '编辑商品运营活动' : '新建商品营销 / 公益扶持活动'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-slate-400 hover:text-slate-700"
            >
              取消
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">关联商品 *</label>
              <select
                required
                disabled={Boolean(form.id)}
                value={form.product_id}
                onChange={(e) => setForm({ ...form, product_id: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white disabled:bg-slate-100"
              >
                {products.length === 0 ? (
                  <option value="">暂无可用在售商品</option>
                ) : (
                  products.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.merchants?.store_name}] {p.name} ({formatMYR(p.price_myr)} · 真实已售 {p.sold_count})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">活动角标标签 *</label>
              <input
                type="text"
                required
                value={form.campaign_badge}
                onChange={(e) => setForm({ ...form, campaign_badge: e.target.value })}
                placeholder="例如：公益扶持 / 慈善义卖"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">活动展示标题 *</label>
              <input
                type="text"
                required
                value={form.campaign_title}
                onChange={(e) => setForm({ ...form, campaign_title: e.target.value })}
                placeholder="例如：孤儿院助学公益扶持专场 · 收益全额捐赠"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">活动状态</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white"
              >
                <option value="active">立即启用（进行中）</option>
                <option value="paused">暂停展示</option>
                <option value="ended">已结束</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">活动目标销量（件）*</label>
              <input
                type="number"
                min="0"
                required
                value={form.target_sales_qty}
                onChange={(e) => setForm({ ...form, target_sales_qty: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                推广活动目标参与人数（人次）*
              </label>
              <input
                type="number"
                min="0"
                required
                value={form.target_participants}
                onChange={(e) => setForm({ ...form, target_participants: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">合作公益机构名称</label>
              <input
                type="text"
                value={form.charity_org_name}
                onChange={(e) => setForm({ ...form, charity_org_name: e.target.value })}
                placeholder="例如：怡保希望孤儿院基金会"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">公益捐赠用途说明</label>
              <input
                type="text"
                value={form.charity_cause}
                onChange={(e) => setForm({ ...form, charity_cause: e.target.value })}
                placeholder="例如：养老院膳食与贫困学生助学金"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">活动开始时间 *</label>
              <input
                type="datetime-local"
                required
                value={form.starts_at}
                onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                活动结束时间（留空表示长期有效）
              </label>
              <input
                type="datetime-local"
                value={form.ends_at}
                onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block font-semibold text-slate-700 mb-1">活动展示内容与宣传介绍</label>
              <textarea
                rows={3}
                value={form.promo_summary}
                onChange={(e) => setForm({ ...form, promo_summary: e.target.value })}
                placeholder="介绍本次商品营销/公益义卖活动的背景、受助机构及商品亮点..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold transition"
            >
              {saving ? '保存中...' : form.id ? '保存活动修改' : '发布运营活动'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : campaigns.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          暂无商品营销或公益运营活动，点击右上角「新建运营活动」即可开始配置。
        </div>
      ) : (
        <div className="space-y-5">
          {campaigns.map((c) => {
            const realSold = c.products?.sold_count ?? 0;
            const targetQty = Math.max(1, c.target_sales_qty ?? 1);
            const pct = Math.min(100, Math.round((realSold / targetQty) * 100));
            const draft = updateDrafts[c.id] || {
              entryType: 'official_note',
              authorLabel: isSuperAdmin
                ? '大马优品平台运营组'
                : `${agentTeamInfo?.name || '代理运营团队'}`,
              content: '',
            };

            return (
              <div
                key={c.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                        {c.campaign_badge}
                      </span>
                      <h3 className="text-base font-bold text-slate-900">{c.campaign_title}</h3>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          STATUS_STYLE[c.status] || STATUS_STYLE.active
                        }`}
                      >
                        {CAMPAIGN_STATUS_LABELS[c.status] || c.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      商品：<strong>{c.products?.name}</strong> · 商家：{c.merchants?.store_name} ·
                      单价 {formatMYR(c.products?.price_myr)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      活动时间：{formatDateTimeMY(c.starts_at)} ~{' '}
                      {c.ends_at ? formatDateTimeMY(c.ends_at) : '长期有效'}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {c.status !== 'active' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(c.id, 'active')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold"
                      >
                        <Play className="w-3.5 h-3.5" /> 启用
                      </button>
                    )}
                    {c.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(c.id, 'paused')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-700 hover:bg-amber-100 font-semibold"
                      >
                        <Pause className="w-3.5 h-3.5" /> 暂停
                      </button>
                    )}
                    {c.status !== 'ended' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(c.id, 'ended')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 font-semibold"
                      >
                        <Square className="w-3.5 h-3.5" /> 结束
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditForm(c)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> 编辑
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCampaign(c.id, c.campaign_title)}
                      className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-50"
                      title="删除活动"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Separated Metrics Row */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                    <div className="text-slate-500">真实交易销量（订单实计）</div>
                    <div className="text-base font-extrabold text-slate-900 mt-0.5">
                      {realSold} 件
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200/70">
                    <div className="text-emerald-800">活动目标销量（运营设定）</div>
                    <div className="text-base font-extrabold text-emerald-700 mt-0.5">
                      {c.target_sales_qty} 件（达成 {pct}%）
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-sky-50/50 border border-sky-200/70">
                    <div className="text-sky-800">推广目标参与人数</div>
                    <div className="text-base font-extrabold text-sky-700 mt-0.5">
                      {c.target_participants} 人次
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-200/70">
                    <div className="text-amber-800 flex items-center gap-1">
                      <HeartHandshake className="w-3.5 h-3.5" /> 公益合作机构
                    </div>
                    <div className="font-bold text-slate-900 mt-0.5 truncate">
                      {c.charity_org_name || '未指定机构'}
                    </div>
                    {c.charity_cause && (
                      <div className="text-[11px] text-slate-500 truncate">{c.charity_cause}</div>
                    )}
                  </div>
                </div>

                {c.promo_summary && (
                  <p className="text-xs text-slate-600 bg-slate-50 rounded-xl p-3 border border-slate-100">
                    {c.promo_summary}
                  </p>
                )}

                {/* Official Notes & Authorized Charity Feedback */}
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <MessageSquarePlus className="w-4 h-4 text-brand-500" />
                    官方宣传留言与授权公益机构反馈（{c.campaign_official_updates?.length || 0}）
                  </div>

                  {(c.campaign_official_updates || []).length > 0 && (
                    <div className="space-y-2">
                      {c.campaign_official_updates.map((u) => (
                        <div
                          key={u.id}
                          className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  u.entry_type === 'charity_feedback'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-sky-100 text-sky-800'
                                }`}
                              >
                                {ENTRY_TYPE_LABELS[u.entry_type] || u.entry_type}
                              </span>
                              <span className="font-bold text-slate-900">{u.author_label}</span>
                              <span className="text-slate-400 text-[10px]">
                                {formatDateTimeMY(u.created_at)}
                              </span>
                            </div>
                            <p className="text-slate-700">{u.content}</p>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteCampaignOfficialUpdate(u.id);
                              await load();
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            title="删除此条官方说明"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add Official Note / Charity Feedback */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                    <select
                      value={draft.entryType}
                      onChange={(e) =>
                        setUpdateDrafts({
                          ...updateDrafts,
                          [c.id]: { ...draft, entryType: e.target.value },
                        })
                      }
                      className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="official_note">官方宣传留言</option>
                      <option value="charity_feedback">授权公益机构反馈</option>
                    </select>
                    <input
                      type="text"
                      value={draft.authorLabel}
                      onChange={(e) =>
                        setUpdateDrafts({
                          ...updateDrafts,
                          [c.id]: { ...draft, authorLabel: e.target.value },
                        })
                      }
                      placeholder="发布主体名称（如：怡保希望孤儿院）"
                      className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-200"
                    />
                    <input
                      type="text"
                      value={draft.content}
                      onChange={(e) =>
                        setUpdateDrafts({
                          ...updateDrafts,
                          [c.id]: { ...draft, content: e.target.value },
                        })
                      }
                      placeholder="输入官方宣传内容或公益机构授权致谢反馈..."
                      className="sm:col-span-4 px-3 py-2 rounded-xl border border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddOfficialUpdate(c)}
                      className="sm:col-span-2 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                    >
                      发布动态
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
