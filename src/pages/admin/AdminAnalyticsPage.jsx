import { useEffect, useState } from 'react';
import { fetchAdminOverview } from '../../services/adminService.js';
import SalesAnalyticsPanel from '../../components/common/SalesAnalyticsPanel.jsx';

export default function AdminAnalyticsPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAdminOverview()
      .then((res) => setOrders(res.allOrders || []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  return <SalesAnalyticsPanel orders={orders} title="全平台销售与交易分析" />;
}
