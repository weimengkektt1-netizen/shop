import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [merchantInfo, setMerchantInfo] = useState(null);
  const [agentTeamInfo, setAgentTeamInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  const hydrateUserContext = useCallback(async (currentSession) => {
    if (!supabase || !currentSession?.user) {
      setProfile(null);
      setMerchantInfo(null);
      setAgentTeamInfo(null);
      setLoading(false);
      return;
    }

    try {
      setAuthError(null);
      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', currentSession.user.id)
        .single();

      if (profileError) throw profileError;

      if (profileData?.account_status === 'suspended') {
        await supabase.auth.signOut();
        setSession(null);
        setProfile(null);
        setMerchantInfo(null);
        setAgentTeamInfo(null);
        setAuthError('您的账号已被停用，请联系所属管理员或平台客服。');
        setLoading(false);
        return;
      }

      setProfile(profileData);

      if (profileData?.role === 'merchant') {
        const { data: mData } = await supabase
          .from('merchants')
          .select('*')
          .eq('owner_id', profileData.id)
          .maybeSingle();
        setMerchantInfo(mData ?? null);
        setAgentTeamInfo(null);
      } else if (profileData?.role === 'agent_admin') {
        const { data: tData } = await supabase
          .from('agent_teams')
          .select('*')
          .eq('agent_admin_id', profileData.id)
          .maybeSingle();
        setAgentTeamInfo(tData ?? null);
        setMerchantInfo(null);
      } else {
        setMerchantInfo(null);
        setAgentTeamInfo(null);
      }
    } catch (err) {
      setAuthError(err.message || '加载用户信息失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      hydrateUserContext(data.session ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      if (nextSession?.user) {
        setLoading(true);
        if (_event === 'SIGNED_IN') {
          import('../services/promotionLoyaltyService.js')
            .then((m) => m.recordLoginLog())
            .catch(() => {});
        }
      }
      hydrateUserContext(nextSession ?? null);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [hydrateUserContext]);

  const refreshProfile = useCallback(async () => {
    if (session) {
      await hydrateUserContext(session);
    }
  }, [session, hydrateUserContext]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setMerchantInfo(null);
    setAgentTeamInfo(null);
  }, []);

  const value = {
    session,
    user: session?.user ?? null,
    profile,
    role: profile?.role ?? null,
    merchantInfo,
    agentTeamInfo,
    loading,
    authError,
    isAuthenticated: Boolean(session?.user && profile),
    isSupabaseConfigured,
    refreshProfile,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth 必须在 AuthProvider 内部使用');
  }
  return ctx;
}
