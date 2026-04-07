import { Loader2 } from 'lucide-react';
import CountdownTimer from './CountdownTimer';

function formatTimeWindow(start, end) {
  if (!start && !end) return null;
  if (start && end) return `Arrive between ${start}–${end}`;
  if (start) return `From ${start}`;
  if (end) return `Until ${end}`;
  return null;
}

function formatDiscount(o) {
  if (o.discount_type === 'percent') return `${Number(o.discount_value)}% off`;
  return `$${Number(o.discount_value)} off`;
}

export default function OfferCard({ offer, onRedeem, loading, countdownEndsAt, countdownDailyEnd }) {
  const windowLabel = formatTimeWindow(offer.daily_start_time, offer.daily_end_time);

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <p className="text-lg font-semibold text-stone-900">{offer.title}</p>
        <p className="mt-1 text-xl font-bold text-accent">{formatDiscount(offer)}</p>
        {windowLabel && <p className="mt-2 text-sm text-stone-600">{windowLabel}</p>}
        <div className="mt-1">
          <CountdownTimer endsAt={countdownEndsAt} dailyEndTime={countdownDailyEnd} />
        </div>
      </div>
      <button
        type="button"
        disabled={loading}
        onClick={() => onRedeem(offer.id)}
        className="inline-flex min-h-[44px] min-w-[140px] items-center justify-center rounded-full bg-accent px-6 py-3 text-sm font-semibold text-white shadow transition hover:bg-accent-dark disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Working…
          </>
        ) : (
          'Redeem'
        )}
      </button>
    </div>
  );
}
