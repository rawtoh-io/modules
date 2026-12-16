import { useEffect, useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useSaveBoard } from '@/hooks/use-boards'
import { useGetMedia } from '@/hooks/use-media'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ColorPicker } from '@/components/ui/color-picker'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSeparator, FieldSet,
} from '@/components/ui/field'
import { AssetPicker } from '@/components/asset-picker'
import { SaveIcon, ImageIcon } from 'lucide-react'
import { z } from 'zod'
import type { Board } from '@module-board/shared/board'

const boardFormSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters").regex(/^[a-z0-9-]+$/, "Only lowercase letters, numbers and hyphens"),
  description: z.string(),
  width: z.number().int().min(1).max(20),
  height: z.number().int().min(1).max(20),
  color: z.string(),
  image: z.string(),
  objectFit: z.string(),
  objectPosition: z.string(),
  customCss: z.string(),
  isDefault: z.boolean(),
})

type BoardFormValues = z.infer<typeof boardFormSchema>

interface BoardFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  board?: Board | null
  onSuccess?: (board: Board) => void
}

export function BoardForm({ open, onOpenChange, board, onSuccess }: BoardFormProps) {
  const isEdit = !!board
  const { data: mediaItems = [] } = useGetMedia()

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<BoardFormValues>({
    resolver: zodResolver(boardFormSchema),
    defaultValues: {
      name: '', slug: '', description: '', width: 5, height: 5,
      color: '#1a1a2e', image: '', objectFit: 'cover', objectPosition: 'center',
      customCss: '', isDefault: false,
    },
  })

  useEffect(() => {
    if (board) {
      reset({
        name: board.name, slug: board.slug, description: board.description,
        width: board.width, height: board.height, color: board.color || '#1a1a2e',
        image: board.image || '', objectFit: board.objectFit || 'cover',
        objectPosition: board.objectPosition || 'center', customCss: board.customCss || '',
        isDefault: board.isDefault,
      })
    } else {
      reset({
        name: '', slug: '', description: '', width: 5, height: 5,
        color: '#1a1a2e', image: '', objectFit: 'cover', objectPosition: 'center',
        customCss: '', isDefault: false,
      })
    }
  }, [board, reset])

  const saveMutation = useSaveBoard(board?.id)

  const [pickerOpen, setPickerOpen] = useState(false)
  const image = watch('image')

  const onSub = (data: BoardFormValues) => {
    saveMutation.mutate(data, {
      onSuccess: (result) => {
        onOpenChange(false)
        onSuccess?.(result)
      },
    })
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] min-w-2xl max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{isEdit ? `Edit ${board.name}` : 'New board'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSub)}>
            <FieldGroup>
              <FieldSet>
                <FieldLegend>General</FieldLegend>
                <FieldGroup>
                  <div className="grid grid-cols-2 gap-4">
                    <Field data-invalid={!!errors.name}>
                      <FieldLabel htmlFor="name">Name</FieldLabel>
                      <Input id="name" {...register('name')} aria-invalid={!!errors.name} />
                      <FieldError errors={[errors.name]} />
                    </Field>
                    <Field data-invalid={!!errors.slug}>
                      <FieldLabel htmlFor="slug">Slug</FieldLabel>
                      <Input id="slug" {...register('slug')} aria-invalid={!!errors.slug} />
                      <FieldError errors={[errors.slug]} />
                    </Field>
                  </div>
                  <Field>
                    <FieldLabel htmlFor="description">Description</FieldLabel>
                    <Textarea id="description" {...register('description')} />
                  </Field>
                </FieldGroup>
              </FieldSet>

              <FieldSeparator />

              <FieldSet>
                <FieldLegend>Grid</FieldLegend>
                <FieldGroup>
                  <div className="grid grid-cols-2 gap-4">
                    <Field>
                      <FieldLabel htmlFor="width">Width</FieldLabel>
                      <Input id="width" type="number" {...register('width', { valueAsNumber: true })} min={1} max={20} />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="height">Height</FieldLabel>
                      <Input id="height" type="number" {...register('height', { valueAsNumber: true })} min={1} max={20} />
                    </Field>
                  </div>
                </FieldGroup>
              </FieldSet>

              <FieldSeparator />

              <FieldSet>
                <FieldLegend>Appearance</FieldLegend>
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="color">Color</FieldLabel>
                    <Controller name="color" control={control} render={({ field }) => (
                      <ColorPicker value={field.value} onChange={field.onChange} clearable />
                    )} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="image">Image</FieldLabel>
                    <div className="flex gap-2">
                      <Input id="image" {...register('image')} placeholder="https://..." />
                      <Button type="button" variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
                        <ImageIcon /> Browse
                      </Button>
                    </div>
                  </Field>
                  {image && (
                    <div className="grid grid-cols-2 gap-4">
                      <Field>
                        <FieldLabel>Fit</FieldLabel>
                        <Controller
                          control={control}
                          name="objectFit"
                          render={({ field }) => (
                            <Select value={field.value} onValueChange={field.onChange}>
                              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="cover">Cover</SelectItem>
                                <SelectItem value="contain">Contain</SelectItem>
                                <SelectItem value="fill">Fill</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Position</FieldLabel>
                        <Controller
                          control={control}
                          name="objectPosition"
                          render={({ field }) => (
                            <Select value={field.value} onValueChange={field.onChange}>
                              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="center">Center</SelectItem>
                                <SelectItem value="top">Top</SelectItem>
                                <SelectItem value="bottom">Bottom</SelectItem>
                                <SelectItem value="left">Left</SelectItem>
                                <SelectItem value="right">Right</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        />
                      </Field>
                    </div>
                  )}
                </FieldGroup>
              </FieldSet>

              <FieldSeparator />

              <FieldSet>
                <FieldLegend>Advanced</FieldLegend>
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="customCss">Custom CSS</FieldLabel>
                    <Textarea id="customCss" {...register('customCss')} className="font-mono text-xs" placeholder=".grid-btn { box-shadow: 0 0 15px #6c5ce7; }" />
                    <FieldDescription>CSS applied to the board view. Use .grid-btn to target elements.</FieldDescription>
                  </Field>
                </FieldGroup>
              </FieldSet>

              <FieldSeparator />

              <Field orientation="horizontal">
                <Controller
                  control={control}
                  name="isDefault"
                  render={({ field }) => (
                    <Checkbox id="is-default" checked={field.value} onCheckedChange={field.onChange} />
                  )}
                />
                <FieldLabel htmlFor="is-default" className="font-normal">Default board</FieldLabel>
              </Field>

              <Field orientation="horizontal">
                <Button type="submit" disabled={saveMutation.isPending}>
                  <SaveIcon /> {saveMutation.isPending ? 'Saving...' : 'Save'}
                </Button>
                {saveMutation.isError && <span className="text-sm text-destructive">{(saveMutation.error as Error).message}</span>}
              </Field>
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>
      <AssetPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        items={mediaItems}
        onSelect={(key) => setValue('image', key)}
      />
    </>
  )
}
