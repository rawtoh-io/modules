import { useState, useMemo, useRef } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { SearchIcon, UploadIcon, Loader2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useUploadMedia } from '@/hooks/use-media'
import type { Media } from '@module-board/shared/media'

interface AssetPickerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: Media[]
  onSelect: (key: string) => void
}

export function AssetPicker({ open, onOpenChange, items, onSelect }: AssetPickerProps) {
  const [search, setSearch] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const upload = useUploadMedia()

  const filtered = useMemo(() => {
    const images = items.filter((m) => m.type.startsWith('image/'))
    if (!search.trim()) return images
    const q = search.toLowerCase()
    return images.filter((m) => m.name.toLowerCase().includes(q) || m.tags.some((t) => t.toLowerCase().includes(q)))
  }, [items, search])

  const handleSelect = (key: string) => {
    onSelect(key)
    onOpenChange(false)
    setSearch('')
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) setSearch('') }}>
      <DialogContent className="sm:max-w-lg max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Select asset</DialogTitle>
        </DialogHeader>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <SearchIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or tag..."
              className="pl-8"
            />
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              upload.mutate([file], {
                onSuccess: ([media]) => handleSelect(media.url),
                onError: (err) => toast.error(`Upload failed: ${err.message}`),
              })
            }}
          />
          <Button type="button" variant="outline" disabled={upload.isPending} onClick={() => inputRef.current?.click()}>
            {upload.isPending ? <Loader2Icon className="animate-spin" /> : <UploadIcon />} Upload
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto min-h-0">
          {filtered.length === 0 ? (
            <p className="text-center text-muted-foreground py-8 text-sm">
              {items.length === 0 ? 'No images yet. Upload one to get started.' : 'No results.'}
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {filtered.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelect(m.url)}
                  className="cursor-pointer rounded-md ring-1 ring-border hover:ring-2 hover:ring-primary overflow-hidden text-left transition-all"
                >
                  {m.type.startsWith('video/') ? (
                    <video src={m.url} className="w-full h-20 object-cover" muted />
                  ) : (
                    <img src={m.url} alt={m.name} className="w-full h-20 object-cover" />
                  )}
                  <p className="text-[0.6rem] text-muted-foreground truncate px-1 py-0.5">{m.name}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
