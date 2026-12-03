import { NOTEBOOK_COLORS, type NotebookColorKey } from '../../../../types/notebooks'

const SIZES = {
  sm: 'h-9 w-7 rounded-[4px] border-l-[5px]',
  md: 'h-14 w-11 rounded-[6px] border-l-[8px]',
  lg: 'h-20 w-16 rounded-[8px] border-l-[10px]',
}

/** Small notebook (cover + darker spine), the same colours as on the app's shelf. */
export function NotebookCover({ colorKey, size = 'md' }: { colorKey: NotebookColorKey; size?: keyof typeof SIZES }) {
  const c = NOTEBOOK_COLORS[colorKey] ?? NOTEBOOK_COLORS.coral
  return (
    <span
      aria-hidden
      className={`relative inline-block shrink-0 shadow-[0_2px_6px_rgba(0,0,0,0.15)] ${SIZES[size]}`}
      style={{ backgroundColor: c.color, borderLeftColor: c.edge }}
    >
      <span className="absolute inset-x-[18%] top-[22%] h-[14%] rounded-[2px] bg-white/80" />
    </span>
  )
}
