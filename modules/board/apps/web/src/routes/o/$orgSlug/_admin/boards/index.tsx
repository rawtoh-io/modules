import { useState } from 'react'
import { createFileRoute, Link, useParams, useNavigate } from '@tanstack/react-router'
import { useGetBoards, useDeleteBoard, useClearTmp } from '@/hooks/use-boards'
import { useConfirm } from '@/hooks/use-confirm'
import { BoardForm } from '@/components/board-form'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardAction } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { PlusIcon, EyeIcon, PencilIcon, Trash2Icon, EraserIcon, MoreVerticalIcon, ExternalLinkIcon } from 'lucide-react'
import type { Board } from '@module-board/shared/board'

export const Route = createFileRoute('/o/$orgSlug/_admin/boards/')({
  component: RouteComponent,
})

function RouteComponent() {
  const { orgSlug } = useParams({ strict: false })
  const navigate = useNavigate()
  const { confirm, ConfirmDialog } = useConfirm()

  const { data: boards = [], isLoading } = useGetBoards()
  const deleteMutation = useDeleteBoard()
  const clearTmpMutation = useClearTmp()

  const [boardFormOpen, setBoardFormOpen] = useState(false)

  const handleNewBoard = () => {
    setBoardFormOpen(true)
  }

  const handleClearTmp = async () => {
    if (await confirm({ title: 'Reset temporary state?', description: 'This will clear all temporary element state.', action: 'Reset', variant: 'destructive' })) {
      clearTmpMutation.mutate()
    }
  }

  const handleDelete = async (b: Board) => {
    if (await confirm({ title: `Delete '${b.name}'?`, description: 'This action cannot be undone.', action: 'Delete', variant: 'destructive' })) {
      deleteMutation.mutate(b.id)
    }
  }

  if (isLoading) return <p className="text-muted-foreground">Loading...</p>

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Boards</CardTitle>
          <CardAction>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" asChild>
                <a href={`/o/${orgSlug}/board`} target="_blank">
                  <ExternalLinkIcon /> Open default board
                </a>
              </Button>
              <Button variant="outline" size="sm" onClick={handleClearTmp}>
                <EraserIcon /> Clear tmp
              </Button>
              <Button size="sm" onClick={handleNewBoard}>
                <PlusIcon /> New board
              </Button>
            </div>
          </CardAction>
        </CardHeader>
        <CardContent>
          {boards.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">No board for this organization.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Slug</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Default</TableHead>
                  <TableHead className="w-20" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {boards.map((b) => (
                  <TableRow key={b.id} className="cursor-pointer" onClick={() => navigate({ to: '/o/$orgSlug/boards/$boardId/edit', params: { orgSlug: orgSlug!, boardId: b.id } })}>
                    <TableCell className="font-mono text-xs">{b.slug}</TableCell>
                    <TableCell>{b.name}</TableCell>
                    <TableCell>{b.width} x {b.height}</TableCell>
                    <TableCell>
                      {b.isDefault && <Badge variant="secondary">Default</Badge>}
                    </TableCell>
                    <TableCell className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="icon-xs" asChild>
                        <a href={`/o/${orgSlug}/board/${b.id}`} target="_blank" title="Open in new tab">
                          <ExternalLinkIcon />
                        </a>
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-xs">
                            <MoreVerticalIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem asChild>
                            <a href={`/o/${orgSlug}/board/${b.id}`} target="_blank">
                              <EyeIcon /> View
                            </a>
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <Link to="/o/$orgSlug/boards/$boardId/edit" params={{ orgSlug: orgSlug!, boardId: b.id }}>
                              <PencilIcon /> Edit
                            </Link>
                          </DropdownMenuItem>
{boards.length > 1 && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onClick={() => handleDelete(b)}>
                                <Trash2Icon /> Delete
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <BoardForm
        open={boardFormOpen}
        onOpenChange={setBoardFormOpen}
        onSuccess={(result) => {
          navigate({ to: '/o/$orgSlug/boards/$boardId/edit', params: { orgSlug: orgSlug!, boardId: result.id } })
        }}
      />
      {ConfirmDialog}
    </>
  )
}
