import { assertSupabaseConfigured, isSupabaseConfigured, supabase } from '../lib/supabase.js';

export const CAMPAIGN_STATUS_LABELS = {
  active: '进行中',
  paused: '已暂停',
  ended: '已结束',
};

export const ENTRY_TYPE_LABELS = {
  official_note: '官方宣传留言',
  charity_feedback: '授权公益机构反馈',
};

export async function fetchActivePublicCampaigns(limit = 4) {
  if (!isSupabaseConfigured || !supabase) return [];
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('product_campaigns')
    .select(
      `
      *,
      products!inner (
        id,
        name,
        slug,
        price_myr,
        compare_at_price_myr,
        sold_count,
        stock_qty,
        rating_avg,
        review_count,
        status,
        merchants!inner ( id, store_name, slug, state, status ),
        product_images ( id, image_url, is_primary, sort_order )
      )
    `
    )
    .eq('status', 'active')
    .eq('products.status', 'active')
    .eq('products.merchants.status', 'active')
    .lte('starts_at', nowIso)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data || []).filter((c) => !c.ends_at || new Date(c.ends_at) >= new Date());
}

export async function fetchPublicCampaignByProductId(productId) {
  if (!isSupabaseConfigured || !supabase || !productId) return null;
  const nowIso = new Date().toISOString();

  const { data: campaign, error: cErr } = await supabase
    .from('product_campaigns')
    .select('*')
    .eq('product_id', productId)
    .eq('status', 'active')
    .lte('starts_at', nowIso)
    .maybeSingle();

  if (cErr) throw cErr;
  if (!campaign) return null;
  if (campaign.ends_at && new Date(campaign.ends_at) < new Date()) return null;

  const { data: updates, error: uErr } = await supabase
    .from('campaign_official_updates')
    .select('*')
    .eq('campaign_id', campaign.id)
    .eq('is_visible', true)
    .order('created_at', { ascending: false });

  if (uErr) throw uErr;
  return { ...campaign, official_updates: updates || [] };
}

export async function fetchManageableProductsForCampaigns({ isSuperAdmin, agentTeamId }) {
  const client = assertSupabaseConfigured();
  let query = client
    .from('products')
    .select(
      `
      id,
      name,
      price_myr,
      sold_count,
      stock_qty,
      status,
      merchants!inner ( id, store_name, agent_team_id )
    `
    )
    .eq('status', 'active')
    .order('created_at', { ascending: false });

  if (!isSuperAdmin && agentTeamId) {
    query = query.eq('merchants.agent_team_id', agentTeamId);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function fetchAllCampaignsScoped() {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('product_campaigns')
    .select(
      `
      *,
      products ( id, name, slug, price_myr, sold_count, stock_qty ),
      merchants ( id, store_name, agent_team_id ),
      campaign_official_updates ( * )
    `
    )
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data || []).map((c) => ({
    ...c,
    campaign_official_updates: [...(c.campaign_official_updates || [])].sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    ),
  }));
}

export async function saveCampaign(payload) {
  const client = assertSupabaseConfigured();
  const record = {
    product_id: payload.product_id,
    campaign_title: payload.campaign_title.trim(),
    campaign_badge: payload.campaign_badge?.trim() || '公益扶持',
    promo_summary: payload.promo_summary?.trim() || '',
    target_sales_qty: Math.max(0, Number(payload.target_sales_qty || 0)),
    target_participants: Math.max(0, Number(payload.target_participants || 0)),
    charity_org_name: payload.charity_org_name?.trim() || '',
    charity_cause: payload.charity_cause?.trim() || '',
    starts_at: payload.starts_at ? new Date(payload.starts_at).toISOString() : new Date().toISOString(),
    ends_at: payload.ends_at ? new Date(payload.ends_at).toISOString() : null,
    status: payload.status || 'active',
  };

  if (payload.id) {
    const { data, error } = await client
      .from('product_campaigns')
      .update(record)
      .eq('id', payload.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await client
    .from('product_campaigns')
    .insert(record)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateCampaignStatus(campaignId, status) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('product_campaigns')
    .update({ status })
    .eq('id', campaignId);
  if (error) throw error;
}

export async function deleteCampaign(campaignId) {
  const client = assertSupabaseConfigured();
  const { error } = await client.from('product_campaigns').delete().eq('id', campaignId);
  if (error) throw error;
}

export async function addCampaignOfficialUpdate({
  campaignId,
  productId,
  entryType,
  authorLabel,
  content,
}) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('campaign_official_updates')
    .insert({
      campaign_id: campaignId,
      product_id: productId,
      entry_type: entryType,
      author_label: authorLabel.trim(),
      content: content.trim(),
      is_visible: true,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteCampaignOfficialUpdate(updateId) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('campaign_official_updates')
    .delete()
    .eq('id', updateId);
  if (error) throw error;
}
