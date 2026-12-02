import { useCallback, useState } from 'react'
import { PATH_COLUMNS, type PathChapter, type PathLayout } from '../../../../types/paths'
import { createChapter, dropInvalidEdges, nodeAt } from '../../../../utils/pathLayout'

export type EdgeToggleResult = 'added' | 'removed' | 'same-row'

/**
 * Editor state of a path layout. Every change returns a NEW layout object
 * (autosave reacts to a new reference).
 */
export function usePathLayout(initial: PathLayout) {
  const [layout, setLayout] = useState(initial)

  const updateChapter = useCallback((chapterId: string, update: (ch: PathChapter) => PathChapter) => {
    setLayout(prev => ({
      ...prev,
      chapters: prev.chapters.map(ch => (ch.id === chapterId ? update(ch) : ch)),
    }))
  }, [])

  // --- Chapters ---

  /** Adds a chapter at the end; returns its id. */
  const addChapter = useCallback((title = ''): string => {
    const chapter = createChapter(title)
    setLayout(prev => ({ ...prev, chapters: [...prev.chapters, chapter] }))
    return chapter.id
  }, [])

  const renameChapter = useCallback(
    (chapterId: string, title: string) => updateChapter(chapterId, ch => ({ ...ch, title })),
    [updateChapter]
  )

  const moveChapter = useCallback((chapterId: string, delta: -1 | 1) => {
    setLayout(prev => {
      const index = prev.chapters.findIndex(ch => ch.id === chapterId)
      const target = index + delta
      if (index < 0 || target < 0 || target >= prev.chapters.length) return prev
      const chapters = [...prev.chapters]
      ;[chapters[index], chapters[target]] = [chapters[target], chapters[index]]
      return { ...prev, chapters }
    })
  }, [])

  const removeChapter = useCallback((chapterId: string) => {
    setLayout(prev => ({ ...prev, chapters: prev.chapters.filter(ch => ch.id !== chapterId) }))
  }, [])

  // --- Rows ---

  /** Inserts an empty row at `row` (everything from `row` down moves one row lower). */
  const insertRow = useCallback(
    (chapterId: string, row: number) =>
      updateChapter(chapterId, ch => ({
        ...ch,
        rows: ch.rows + 1,
        nodes: ch.nodes.map(n => (n.row >= row ? { ...n, row: n.row + 1 } : n)),
      })),
    [updateChapter]
  )

  /** Removes an EMPTY row (rows below move up; edge directions stay valid). */
  const removeRow = useCallback(
    (chapterId: string, row: number) =>
      updateChapter(chapterId, ch => {
        if (ch.rows <= 1 || ch.nodes.some(n => n.row === row)) return ch
        return {
          ...ch,
          rows: ch.rows - 1,
          nodes: ch.nodes.map(n => (n.row > row ? { ...n, row: n.row - 1 } : n)),
        }
      }),
    [updateChapter]
  )

  // --- Modules (nodes) ---

  /** Puts a module into an empty cell. Returns the new node id (null = cell taken). */
  const placeModule = useCallback(
    (chapterId: string, moduleId: string, row: number, col: number): string | null => {
      const chapter = layout.chapters.find(ch => ch.id === chapterId)
      if (!chapter || nodeAt(chapter, row, col)) return null
      const id = crypto.randomUUID()
      updateChapter(chapterId, ch =>
        nodeAt(ch, row, col) ? ch : { ...ch, nodes: [...ch.nodes, { id, module_id: moduleId, row, col }] }
      )
      return id
    },
    [layout, updateChapter]
  )

  /** Puts a module into the first free cell (row by row), adding a row when the grid is full. */
  const appendModule = useCallback((chapterId: string, moduleId: string): string => {
    const id = crypto.randomUUID()
    setLayout(prev => ({
      ...prev,
      chapters: prev.chapters.map(ch => {
        if (ch.id !== chapterId) return ch
        for (let row = 0; row < ch.rows; row++) {
          for (const col of [1, 0, 2]) {
            if (!nodeAt(ch, row, col)) {
              return { ...ch, nodes: [...ch.nodes, { id, module_id: moduleId, row, col }] }
            }
          }
        }
        return { ...ch, rows: ch.rows + 1, nodes: [...ch.nodes, { id, module_id: moduleId, row: ch.rows, col: 1 }] }
      }),
    }))
    return id
  }, [])

  /**
   * Moves a node to another cell; if the cell is taken, the two swap.
   * Connections that would no longer point down are dropped.
   */
  const moveNode = useCallback(
    (chapterId: string, nodeId: string, row: number, col: number) =>
      updateChapter(chapterId, ch => {
        const node = ch.nodes.find(n => n.id === nodeId)
        if (!node || (node.row === row && node.col === col) || col < 0 || col >= PATH_COLUMNS) return ch
        const other = nodeAt(ch, row, col)
        const nodes = ch.nodes.map(n => {
          if (n.id === nodeId) return { ...n, row, col }
          if (other && n.id === other.id) return { ...n, row: node.row, col: node.col }
          return n
        })
        const moved = { ...ch, nodes }
        return { ...moved, edges: dropInvalidEdges(moved) }
      }),
    [updateChapter]
  )

  const removeNode = useCallback(
    (chapterId: string, nodeId: string) =>
      updateChapter(chapterId, ch => ({
        ...ch,
        nodes: ch.nodes.filter(n => n.id !== nodeId),
        edges: ch.edges.filter(e => e.from !== nodeId && e.to !== nodeId),
      })),
    [updateChapter]
  )

  // --- Connections ---

  /**
   * Adds or removes the connection between two nodes. Direction comes from
   * the rows: the upper module unlocks the lower one. Same row = not allowed.
   */
  const toggleEdge = useCallback(
    (chapterId: string, aId: string, bId: string): EdgeToggleResult | null => {
      const chapter = layout.chapters.find(ch => ch.id === chapterId)
      const a = chapter?.nodes.find(n => n.id === aId)
      const b = chapter?.nodes.find(n => n.id === bId)
      if (!chapter || !a || !b || a.id === b.id) return null
      if (a.row === b.row) return 'same-row'

      const [from, to] = a.row < b.row ? [a.id, b.id] : [b.id, a.id]
      const exists = chapter.edges.some(e => e.from === from && e.to === to)
      updateChapter(chapterId, ch => ({
        ...ch,
        edges: exists
          ? ch.edges.filter(e => !(e.from === from && e.to === to))
          : ch.edges.some(e => e.from === from && e.to === to)
            ? ch.edges
            : [...ch.edges, { from, to }],
      }))
      return exists ? 'removed' : 'added'
    },
    [layout, updateChapter]
  )

  const removeEdge = useCallback(
    (chapterId: string, from: string, to: string) =>
      updateChapter(chapterId, ch => ({ ...ch, edges: ch.edges.filter(e => !(e.from === from && e.to === to)) })),
    [updateChapter]
  )

  return {
    layout,
    replaceLayout: setLayout,
    addChapter,
    renameChapter,
    moveChapter,
    removeChapter,
    insertRow,
    removeRow,
    placeModule,
    appendModule,
    moveNode,
    removeNode,
    toggleEdge,
    removeEdge,
  }
}
