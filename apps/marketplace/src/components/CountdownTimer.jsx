import { useEffect, useState } from 'react';

function formatDuration(ms) {
  if (ms <= 0) return null;
  const totalSecs = Math.floor(ms / 1000);
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  const s = totalSecs % 60;
  return `${m}m ${s}s`;
}

function colorClass(msLeft) {
  if (msLeft < 60 * 60 * 1000) return 'text-red-600';
  if (msLeft < 4 * 60 * 60 * 1000) return 'text-amber-600';
  return 'text-stone-500';
}

export default function CountdownTimer({ endsAt, dailyEndTime }) {
  const [label, setLabel] = useState('');
  const [color, setColor] = useState('text-stone-500');

  useEffect(() => {
    function compute() {
      const now = Date.now();

      if (endsAt) {
        const end = new Date(endsAt).getTime();
        const ms = end - now;
        if (ms > 0 && ms < 24 * 60 * 60 * 1000) {
          const formatted = formatDuration(ms);
          setLabel(formatted ? `Ends in ${formatted}` : '');
          setColor(colorClass(ms));
          return;
        }
      }

      if (dailyEndTime) {
        const [h, m] = dailyEndTime.split(':').map(Number);
        const end = new Date();
        end.setHours(h, m, 0, 0);
        const ms = end.getTime() - now;
        if (ms > 0 && ms < 2 * 60 * 60 * 1000) {
          const formatted = formatDuration(ms);
          setLabel(formatted ? `Ends in ${formatted}` : '');
          setColor(colorClass(ms));
          return;
        }
        if (ms > 0) {
          setLabel(`Today until ${dailyEndTime}`);
          setColor('text-stone-500');
          return;
        }
      }

      setLabel('');
    }

    compute();
    const id = setInterval(compute, 1000);
    return () => clearInterval(id);
  }, [endsAt, dailyEndTime]);

  if (!label) return null;
  return <span className={`text-xs font-medium ${color}`}>{label}</span>;
}
