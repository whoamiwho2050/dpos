export default function StatStrip() {
  const stats = [
    { value: 'Many', label: 'Partner venues' },
    { value: 'Up to 50%', label: 'Off your bill' },
    { value: 'Wallet', label: 'Easy top-ups' },
  ];
  return (
    <div className="grid grid-cols-1 gap-6 rounded-2xl border border-stone-200 bg-white px-6 py-8 shadow-card sm:grid-cols-3">
      {stats.map((s) => (
        <div key={s.label} className="text-center">
          <p className="text-2xl font-bold text-brand">{s.value}</p>
          <p className="mt-1 text-sm text-stone-600">{s.label}</p>
        </div>
      ))}
    </div>
  );
}
