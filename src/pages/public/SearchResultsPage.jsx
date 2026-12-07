import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { fetchProducts } from '../../services/catalogService.js';
import ProductCard from '../../components/storefront/ProductCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

export default function SearchResultsPage() {
  const [searchParams] = useSearchParams();
  const q = searchParams.get('q') || '';
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchProducts({ search: q })
      .then((data) => {
        if (active) setProducts(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [q]);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          搜索结果：{q ? `“${q}”` : '全部商品'}
        </h1>
        <p className="text-xs text-slate-500 mt-1">共找到 {products.length} 件匹配商品</p>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, idx) => (
            <div key={idx} className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <EmptyState
          icon={Search}
          title={`未找到与“${q}”相关的商品`}
          description="请尝试更换关键词，或浏览全部商品与分类。"
          action={
            <Link
              to="/products"
              className="px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold"
            >
              浏览全部商品
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
