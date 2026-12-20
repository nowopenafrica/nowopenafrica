import { Clapperboard, LayoutTemplate } from 'lucide-react';

export type TemplateKind = 'design' | 'video';

/*
 * One switch between the two template shelves on Create: the ready-made
 * designs (Template Bank) and the video templates. Counts are what each
 * shelf really holds for this visitor; with no video templates to show the
 * switch is not drawn at all, so it never offers an empty shelf.
 */
export default function TemplateKindToggle({
  kind, onChange, designs, videos,
}: { kind: TemplateKind; onChange: (k: TemplateKind) => void; designs: number; videos: number }) {
  if (videos === 0) return null;
  const item = (k: TemplateKind, label: string, n: number, Icon: typeof Clapperboard) => {
    const on = kind === k;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={on}
        data-template-kind={k}
        onClick={() => onChange(k)}
        className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition sm:flex-none ${
          on
            ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200 dark:bg-gray-900 dark:text-white dark:ring-gray-700'
            : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
        }`}
      >
        <Icon size={16} aria-hidden />
        {label}
        <span className={`rounded-full px-2 py-0.5 text-xs ${on ? 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300' : 'bg-gray-200/70 text-gray-600 dark:bg-gray-800 dark:text-gray-400'}`}>
          {n.toLocaleString()}
        </span>
      </button>
    );
  };
  return (
    <div
      role="radiogroup"
      aria-label="Templates to show"
      data-testid="template-kind-toggle"
      className="flex w-full gap-1 rounded-2xl bg-gray-100 p-1 sm:inline-flex sm:w-auto dark:bg-gray-800"
    >
      {item('design', 'Design templates', designs, LayoutTemplate)}
      {item('video', 'Video templates', videos, Clapperboard)}
    </div>
  );
}
