import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchTeamOrders } from '../../services/agentService.js';
import SalesAnalyticsPanel from '../../components/common/SalesAnalyticsPanel.jsx';

export default function AgentAnalyticsPage() {
  const { agentTeamInfo } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!agentTeamInfo?.id) return;
    fetchTeamOrders(agentTeamInfo.id)
      .then(setOrders)
      .finally(() => setLoading(false));
  }, [agentTeamInfo?.id]);

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  return <SalesAnalyticsPanel orders={orders} title="代理团队销售统计分析" />;
}
