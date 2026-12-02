import { GraduationCap } from 'lucide-react'
import type { ModuleKind } from '../../types/paths'
import { MODULE_KIND_ICONS } from './moduleKind'

export function ModuleKindIcon({ kind, className = 'size-4' }: { kind: ModuleKind; className?: string }) {
  const Icon = MODULE_KIND_ICONS[kind] ?? GraduationCap
  return <Icon className={className} />
}
