const CUISINES = ['All', 'Italian', 'Japanese', 'Chinese', 'Thai', 'Mexican', 'Indian', 'Pizza', 'Burgers', 'Seafood', 'Cafe', 'Bar'];

export default function CuisineFilterPills({ selected, onChange }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-none">
      {CUISINES.map((c) => {
        const isActive = (c === 'All' && !selected) || c === selected;
        return (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c === 'All' ? null : c)}
            className={`shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
              isActive
                ? 'border-brand bg-brand text-white'
                : 'border-stone-200 bg-white text-stone-700 hover:border-brand/40 hover:text-brand'
            }`}
          >
            {c}
          </button>
        );
      })}
    </div>
  );
}
