import { assertSupabaseConfigured } from '../lib/supabase.js';

export async function fetchBuyerAddresses(buyerId) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('shipping_addresses')
    .select('*')
    .eq('buyer_id', buyerId)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function saveBuyerAddress(buyerId, payload) {
  const client = assertSupabaseConfigured();
  if (payload.is_default) {
    await client
      .from('shipping_addresses')
      .update({ is_default: false })
      .eq('buyer_id', buyerId);
  }

  if (payload.id) {
    const { data, error } = await client
      .from('shipping_addresses')
      .update({
        recipient_name: payload.recipient_name,
        phone: payload.phone,
        address_line_1: payload.address_line_1,
        address_line_2: payload.address_line_2 || '',
        postcode: payload.postcode,
        city: payload.city,
        state: payload.state,
        is_default: Boolean(payload.is_default),
      })
      .eq('id', payload.id)
      .eq('buyer_id', buyerId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await client
    .from('shipping_addresses')
    .insert({
      buyer_id: buyerId,
      recipient_name: payload.recipient_name,
      phone: payload.phone,
      address_line_1: payload.address_line_1,
      address_line_2: payload.address_line_2 || '',
      postcode: payload.postcode,
      city: payload.city,
      state: payload.state,
      is_default: Boolean(payload.is_default),
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteBuyerAddress(buyerId, addressId) {
  const client = assertSupabaseConfigured();
  const { error } = await client
    .from('shipping_addresses')
    .delete()
    .eq('id', addressId)
    .eq('buyer_id', buyerId);
  if (error) throw error;
}

export async function updateBuyerProfile(userId, { full_name, phone, avatar_url }) {
  const client = assertSupabaseConfigured();
  const { data, error } = await client
    .from('profiles')
    .update({
      full_name: full_name.trim(),
      phone: phone?.trim() || '',
      avatar_url: avatar_url?.trim() || null,
    })
    .eq('id', userId)
    .select()
    .single();
  if (error) throw error;
  return data;
}
