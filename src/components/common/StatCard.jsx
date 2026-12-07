export default function StatCard({ title, value, subtitle, icon: Icon, accent = 'brand' }) {
  const accentMap = {
    brand: 'bg-brand-50 text-brand-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    sky: 'bg-sky-50 text-sky-600',
    amber: 'bg-amber-50 text-amber-600',
    purple: 'bg-purple-50 text-purple-600',
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-card flex items-start justify-between gap-4">
      <div className="space-y-1 min-w-0">
        <div className="text-xs font-medium text-slate-500">{title}</div>
        <div className="text-2xl font-extrabold text-slate-900 tracking-tight truncate">
          {value}
        </div>
        {subtitle && <div className="text-xs text-slate-400">{subtitle}</div>}
      </div>
      {Icon && (
        <div
          className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
            accentMap[accent] || accentMap.brand
          }`}
        >
          <Icon className="w-5 h-5" />
        </div>
      )}
    </div>
  );
}
