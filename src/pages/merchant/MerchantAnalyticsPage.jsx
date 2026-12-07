import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchMerchantOrders } from '../../services/merchantService.js';
import SalesAnalyticsPanel from '../../components/common/SalesAnalyticsPanel.jsx';

export default function MerchantAnalyticsPage() {
  const { merchantInfo } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!merchantInfo?.id) return;
    fetchMerchantOrders(merchantInfo.id)
      .then(setOrders)
      .finally(() => setLoading(false));
  }, [merchantInfo?.id]);

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  return <SalesAnalyticsPanel orders={orders} title="本店销售数据分析" />;
}
