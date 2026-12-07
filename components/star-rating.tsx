'use client';

type Props = {
  value: number;
  onChange?: (value: number) => void;
  label: string;
  readOnly?: boolean;
  size?: 'sm' | 'md';
};

const NAMES = ['', '需要重做', '勉强可用', '基本合格', '完成度好', '可以直接用'];

export function StarRating({ value, onChange, label, readOnly = false, size = 'md' }: Props) {
  const select = (next: number) => { if (!readOnly) onChange?.(next); };
  return (
    <div className={`star-rating ${readOnly ? 'is-readonly' : ''} ${size === 'sm' ? 'is-sm' : ''}`} role={readOnly ? 'img' : 'radiogroup'} aria-label={label}>
      {[1, 2, 3, 4, 5].map(n => (
        <button
          key={n}
          type="button"
          role={readOnly ? undefined : 'radio'}
          aria-checked={readOnly ? undefined : value === n}
          aria-label={`${n} 星：${NAMES[n]}`}
          tabIndex={readOnly ? -1 : (value === n || (!value && n === 1) ? 0 : -1)}
          disabled={readOnly}
          className={n <= value ? 'on' : ''}
          onClick={() => select(n)}
          onKeyDown={e => {
            if (readOnly) return;
            if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); select(Math.min(5, value + 1)); }
            if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); select(Math.max(1, value - 1)); }
            if (e.key === 'Home') { e.preventDefault(); select(1); }
            if (e.key === 'End') { e.preventDefault(); select(5); }
          }}
        >★</button>
      ))}
      {!readOnly && value > 0 && <span className="star-hint">{value} 星 · {NAMES[value]}</span>}
    </div>
  );
}
