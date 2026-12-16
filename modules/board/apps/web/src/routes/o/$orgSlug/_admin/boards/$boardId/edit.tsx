import { useState, useRef, useCallback, useMemo, useLayoutEffect } from 'react'
import { createFileRoute, useParams, Link } from '@tanstack/react-router'
import { toast } from 'sonner'
import ReactGridLayout, { useContainerWidth, noCompactor, type EventCallback, type LayoutItem } from 'react-grid-layout'
import { GridBackground } from 'react-grid-layout/extras'
import { useGetBoardLayout, useCreateElement, useUpdateElement, useDeleteElement } from '@/hooks/use-elements'
import { useGetMedia } from '@/hooks/use-media'
import { useGetBoards } from '@/hooks/use-boards'
import { useConfirm } from '@/hooks/use-confirm'
import { ElementForm } from '@/components/element-form'
import type { ElementFormValues } from '@/components/element-form'
import { BoardForm } from '@/components/board-form'
import { Button } from '@/components/ui/button'
import { Trash2Icon, CopyIcon, PencilIcon, ExternalLinkIcon, MousePointerClickIcon, TypeIcon, ToggleLeftIcon, HashIcon, ArrowRightIcon, ArrowLeftIcon } from 'lucide-react'

const TYPE_ICONS = { button: MousePointerClickIcon, text: TypeIcon, switch: ToggleLeftIcon } as const
import type { Element as BoardElement } from '@module-board/shared/element'

import '@/styles/react-grid-layout.css'

export const Route = createFileRoute('/o/$orgSlug/_admin/boards/$boardId/edit')({
  component: RouteComponent,
})

const MARGIN: [number, number] = [4, 4]
const PADDING: [number, number] = [4, 4]


function RouteComponent() {
  const { orgSlug, boardId } = useParams({ strict: false })

  const { data, refetch: invalidate } = useGetBoardLayout(boardId)
  const { data: mediaItems = [] } = useGetMedia()
  const { data: boards = [] } = useGetBoards()

  const board = data?.board
  const elements = data?.elements ?? []

  const [modalOpen, setModalOpen] = useState(false)
  const [editElement, setEditElement] = useState<BoardElement | null>(null)
  const [defaultPosition, setDefaultPosition] = useState<{ row: number; col: number } | undefined>()
  const [boardFormOpen, setBoardFormOpen] = useState(false)
  const [containerHeight, setContainerHeight] = useState(0)

  const { confirm, ConfirmDialog } = useConfirm()
  const { width, containerRef, mounted } = useContainerWidth()
  const interactingRef = useRef(false)

  const createMutation = useCreateElement(boardId)
  const updateMutation = useUpdateElement(boardId)
  const deleteMutation = useDeleteElement(boardId)

  // Observe container height — runs after useContainerWidth has attached its ref
  useLayoutEffect(() => {
    const node = containerRef.current
    if (!node) return
    setContainerHeight(node.getBoundingClientRect().height)
    const observer = new ResizeObserver(([entry]) => {
      setContainerHeight(entry.contentRect.height)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [containerRef, mounted])

  const compactor = useMemo(() => ({
    ...noCompactor,
    preventCollision: true,
  }), [])

  const rowHeight = board && containerHeight > 0
    ? (containerHeight - PADDING[1] * 2 - MARGIN[1] * (board.height - 1)) / board.height
    : 60

  // Convert elements to RGL layout
  const layout: LayoutItem[] = useMemo(() =>
    elements.map((el) => ({
      i: el.id,
      x: el.columnStart,
      y: el.rowStart,
      w: el.columnEnd - el.columnStart,
      h: el.rowEnd - el.rowStart,
      minW: 1,
      minH: 1,
    })),
    [elements]
  )

  const openNew = (row: number, col: number) => {
    setEditElement(null)
    setDefaultPosition({ row, col })
    setModalOpen(true)
  }

  const openEdit = (el: BoardElement) => {
    setEditElement(el)
    setDefaultPosition(undefined)
    setModalOpen(true)
  }

  const onMutationSuccess = () => setModalOpen(false)

  const handleFormSubmit = (data: ElementFormValues, id?: string) => {
    if (id) { updateMutation.mutate({ ...data, id }, { onSuccess: onMutationSuccess }) }
    else { createMutation.mutate(data, { onSuccess: onMutationSuccess }) }
  }

  const savePosition = useCallback(
    (el: BoardElement, rs: number, re: number, cs: number, ce: number) => {
      updateMutation.mutate({
        id: el.id, slug: el.slug || '', type: el.type, text: el.text,
        color: el.color || '', image: el.image || '',
        objectFit: el.objectFit || 'cover', objectPosition: el.objectPosition || 'center',
        customCss: el.customCss || '', targetBoardId: el.targetBoardId || '',
        rowStart: rs, rowEnd: re, columnStart: cs, columnEnd: ce,
      })
    },
    [updateMutation]
  )

  // --- RGL callbacks ---
  const onDragStop: EventCallback = useCallback(
    (_layout, _oldItem, newItem) => {
      interactingRef.current = true
      requestAnimationFrame(() => { interactingRef.current = false })
      if (!newItem) return
      const el = elements.find((e) => e.id === newItem.i)
      if (!el) return
      if (newItem.x === el.columnStart && newItem.y === el.rowStart) return
      savePosition(el, newItem.y, newItem.y + newItem.h, newItem.x, newItem.x + newItem.w)
    },
    [elements, savePosition]
  )

  const onResizeStop: EventCallback = useCallback(
    (_layout, _oldItem, newItem) => {
      interactingRef.current = true
      requestAnimationFrame(() => { interactingRef.current = false })
      if (!newItem) return
      const el = elements.find((e) => e.id === newItem.i)
      if (!el) return
      const changed = newItem.x !== el.columnStart || newItem.y !== el.rowStart
        || newItem.w !== (el.columnEnd - el.columnStart) || newItem.h !== (el.rowEnd - el.rowStart)
      if (changed) {
        savePosition(el, newItem.y, newItem.y + newItem.h, newItem.x, newItem.x + newItem.w)
      }
    },
    [elements, savePosition]
  )

  // Click on empty area -> compute grid cell and create new element
  const onBackgroundClick = useCallback(
    (e: React.MouseEvent) => {
      if (interactingRef.current) return
      if ((e.target as HTMLElement).closest('.react-grid-item')) return
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect || !board) return
      const relX = e.clientX - rect.left - PADDING[0]
      const relY = e.clientY - rect.top - PADDING[1]
      const cellW = (rect.width - PADDING[0] * 2 - MARGIN[0] * (board.width - 1)) / board.width
      const cellH = rowHeight
      const col = Math.floor(relX / (cellW + MARGIN[0]))
      const row = Math.floor(relY / (cellH + MARGIN[1]))
      if (col < 0 || col >= board.width || row < 0 || row >= board.height) return
      const occupied = new Set<string>()
      for (const el of elements) {
        for (let r = el.rowStart; r < el.rowEnd; r++)
          for (let c = el.columnStart; c < el.columnEnd; c++) occupied.add(`${r}-${c}`)
      }
      if (!occupied.has(`${row}-${col}`)) {
        openNew(row, col)
      }
    },
    [board, elements, rowHeight, containerRef]
  )


  return (
    <div className="flex flex-col flex-1 min-h-0 min-w-0">
      {board && (
        <div className="flex items-center justify-between shrink-0 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <Button variant="ghost" size="icon-xs" asChild title="Back to boards">
              <Link to="/o/$orgSlug/boards" params={{ orgSlug: orgSlug! }}>
                <ArrowLeftIcon />
              </Link>
            </Button>
            <h2 className="text-lg font-semibold truncate">{board.name}</h2>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/o/$orgSlug/board/$boardId" params={{ orgSlug: orgSlug!, boardId: boardId! }} target="_blank">
                <ExternalLinkIcon /> Preview
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setBoardFormOpen(true)}>
              <PencilIcon /> Edit Board
            </Button>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-hidden min-w-0 relative">
        <div
          ref={containerRef}
          className="rounded-lg absolute inset-0 overflow-hidden"
          style={{ background: board?.color || undefined }}
          onClick={board ? onBackgroundClick : undefined}
        >
          {board && mounted && (
            <>
              {containerHeight > 0 && <GridBackground
                width={width}
                cols={board.width}
                rowHeight={rowHeight}
                margin={MARGIN}
                containerPadding={PADDING}
                rows={board.height}
                height={containerHeight || undefined}
                color="rgba(255,255,255,0.08)"
                borderRadius={6}
                style={{ position: 'absolute', inset: 0, zIndex: 0, cursor: 'pointer', width: '100%', height: '100%' }}
              />}
              <ReactGridLayout
                width={width}
                layout={layout}
                gridConfig={{
                  cols: board.width,
                  rowHeight,
                  margin: MARGIN,
                  containerPadding: PADDING,
                  maxRows: board.height,
                }}
                compactor={compactor}
                resizeConfig={{
                  enabled: true,
                  handles: ['n', 's', 'e', 'w'],
                }}
                dragConfig={{
                  enabled: true,
                  threshold: 5,
                  cancel: '.no-drag',
                }}
                autoSize={false}
                style={{ height: '100%', width: '100%', position: 'relative', zIndex: 1 }}
                onDragStop={onDragStop}
                onResizeStop={onResizeStop}
              >
                {elements.map((el) => {
                  const isVideo = el.image && /\.(mp4|webm|ogg)$/i.test(el.image)
                  const fit = el.objectFit || 'cover'
                  const pos = el.objectPosition || 'center'
                  const Icon = TYPE_ICONS[el.type as keyof typeof TYPE_ICONS] ?? MousePointerClickIcon
                  return (
                    <div
                      key={el.id}
                      className="grid-btn rounded-md flex flex-col items-center justify-center relative cursor-grab ring-1 ring-inset ring-white/10 hover:ring-2 hover:ring-primary overflow-hidden select-none group"
                      style={{ background: el.color || undefined }}
                      onClick={() => { if (!interactingRef.current) openEdit(el) }}
                    >
                      {el.image && (isVideo ? (
                        <video src={el.image} className="absolute inset-0 w-full h-full pointer-events-none" style={{ objectFit: fit as never, objectPosition: pos }} autoPlay loop muted playsInline />
                      ) : (
                        <img src={el.image} alt="" className="absolute inset-0 w-full h-full pointer-events-none" style={{ objectFit: fit as never, objectPosition: pos }} />
                      ))}
                      {el.image && <div className="absolute inset-0 bg-black/40 z-[1] pointer-events-none" />}
                      <span className="relative z-[2] whitespace-pre-line text-center font-semibold text-sm text-white drop-shadow-lg pointer-events-none">{el.text}</span>
                      <div className="absolute top-2 left-2 z-[2] flex flex-col gap-0.5 text-[0.65rem] text-white/50 pointer-events-none">
                        <span className="flex items-center gap-1"><Icon className="size-3" />{el.type}</span>
                        {el.slug && <span className="flex items-center gap-1"><HashIcon className="size-3" />{el.slug}</span>}
                        {el.type === 'switch' && el.targetBoardId && (
                          <span className="flex items-center gap-1"><ArrowRightIcon className="size-3" />{boards.find((b) => b.id === el.targetBoardId)?.name ?? '?'}</span>
                        )}
                      </div>
                      <div className="absolute top-2 right-2 hidden group-hover:flex gap-0.5 z-10 no-drag">
                        <Button
                          variant="secondary"
                          size="icon-xs"
                          onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(el.id); toast.success('ID copied') }}
                        >
                          <CopyIcon />
                        </Button>
                        <Button
                          variant="destructive"
                          size="icon-xs"
                          onClick={async (e) => { e.stopPropagation(); if (await confirm({ title: 'Delete this element?', action: 'Delete', variant: 'destructive' })) deleteMutation.mutate(el.id) }}
                        >
                          <Trash2Icon />
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </ReactGridLayout>
            </>
          )}
        </div>
        {!board && <p className="text-muted-foreground p-4">Loading...</p>}
      </div>

      <ElementForm
        open={modalOpen}
        onOpenChange={setModalOpen}
        element={editElement}
        defaultPosition={defaultPosition}
        mediaItems={mediaItems}
        boards={boards}
        onSubmit={handleFormSubmit}
        isPending={createMutation.isPending || updateMutation.isPending}
      />
      <BoardForm
        open={boardFormOpen}
        onOpenChange={setBoardFormOpen}
        board={board}
        onSuccess={() => invalidate()}
      />
      {ConfirmDialog}
    </div>
  )
}
