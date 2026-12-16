import { useCallback } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useDropzone } from 'react-dropzone'
import { useGetMedia, useUploadMedia, useDeleteMedia } from '@/hooks/use-media'
import { hubAppUrl } from '@/api/hub'
import { useOrg } from '@/hooks/use-auth'
import { useConfirm } from '@/hooks/use-confirm'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { UploadCloudIcon, Trash2Icon, CopyIcon, Loader2Icon, ExternalLinkIcon, FileAudioIcon } from 'lucide-react'

export const Route = createFileRoute('/o/$orgSlug/_admin/media')({
  component: RouteComponent,
})

function RouteComponent() {
  const { confirm, ConfirmDialog } = useConfirm()

  const org = useOrg()
  const { data: items = [] } = useGetMedia()
  const uploadMutation = useUploadMedia()
  const deleteMutation = useDeleteMedia()
  const uploading = uploadMutation.isPending

  const onDrop = useCallback((files: File[]) => {
    uploadMutation.mutate(files, {
      onError: (err) => toast.error("Upload failed: " + err.message),
    })
  }, [uploadMutation])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/*': [], 'audio/*': [], 'video/*': [] },
    disabled: uploading,
  })

  return (
    <>
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Media</CardTitle>
        <Button variant="outline" size="sm" asChild>
          <a href={`${hubAppUrl}/o/${org.slug}/media`} target="_blank" rel="noreferrer">
            Manage in Rawtoh <ExternalLinkIcon />
          </a>
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-muted-foreground">Files are stored in the organization's Rawtoh media library and are public to anyone with the URL.</p>
        <div
          {...getRootProps()}
          className={`flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-center transition-colors cursor-pointer ${
            isDragActive
              ? 'border-primary bg-primary/5'
              : 'border-border hover:border-muted-foreground'
          } ${uploading ? 'pointer-events-none opacity-50' : ''}`}
        >
          <input {...getInputProps()} />
          {uploading ? (
            <>
              <Loader2Icon className="size-8 text-muted-foreground animate-spin" />
              <p className="text-sm text-muted-foreground">Uploading...</p>
            </>
          ) : isDragActive ? (
            <>
              <UploadCloudIcon className="size-8 text-primary" />
              <p className="text-sm text-primary">Drop files here</p>
            </>
          ) : (
            <>
              <UploadCloudIcon className="size-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Drag & drop files here, or click to browse</p>
              <p className="text-xs text-muted-foreground">Images, audio and video</p>
            </>
          )}
        </div>
        {items.length === 0 ? (
          <p className="text-center text-muted-foreground py-8">No media uploaded yet.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {items.map((m) => (
              <div key={m.id} className="rounded-lg overflow-hidden ring-1 ring-border group relative">
                {m.type.startsWith('video/') ? (
                  <video src={m.url} className="w-full h-32 object-cover" muted />
                ) : m.type.startsWith('audio/') ? (
                  <div className="flex h-32 w-full items-center justify-center bg-muted">
                    <FileAudioIcon className="size-8 text-muted-foreground" />
                  </div>
                ) : (
                  <img src={m.url} alt={m.name} className="w-full h-32 object-cover" />
                )}
                <div className="p-2">
                  <p className="text-xs truncate">{m.name}</p>
                  <p className="text-xs text-muted-foreground">{(m.size / 1024).toFixed(1)} KB</p>
                </div>
                <div className="absolute top-1 right-1 hidden group-hover:flex gap-1">
                  <Button variant="secondary" size="icon-xs" onClick={() => navigator.clipboard.writeText(m.url)}>
                    <CopyIcon />
                  </Button>
                  <Button variant="destructive" size="icon-xs" onClick={async () => { if (await confirm({ title: 'Delete this media?', action: 'Delete', variant: 'destructive' })) deleteMutation.mutate(m.id) }}>
                    <Trash2Icon />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
    {ConfirmDialog}
    </>
  )
}
