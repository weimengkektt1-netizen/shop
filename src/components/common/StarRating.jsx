import { Star } from 'lucide-react';

export default function StarRating({
  value = 0,
  size = 'sm',
  interactive = false,
  onChange,
}) {
  const num = Number(value || 0);
  const sizeCls = size === 'lg' ? 'w-5 h-5' : size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  return (
    <div className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= Math.round(num);
        if (interactive) {
          return (
            <button
              key={star}
              type="button"
              onClick={() => onChange?.(star)}
              className="p-0.5 focus:outline-none"
              aria-label={`评分 ${star} 星`}
            >
              <Star
                className={`${sizeCls} transition ${
                  star <= num
                    ? 'fill-amber-400 text-amber-400'
                    : 'text-slate-300 hover:text-amber-300'
                }`}
              />
            </button>
          );
        }
        return (
          <Star
            key={star}
            className={`${sizeCls} ${
              filled ? 'fill-amber-400 text-amber-400' : 'text-slate-200'
            }`}
          />
        );
      })}
    </div>
  );
}
