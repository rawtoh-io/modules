import { useEffect, useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ColorPicker } from '@/components/ui/color-picker'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSeparator, FieldSet,
} from '@/components/ui/field'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { AssetPicker } from '@/components/asset-picker'
import { SaveIcon, ImageIcon } from 'lucide-react'
import { z } from 'zod'
import type { Board } from '@module-board/shared/board'
import type { Element as BoardElement } from '@module-board/shared/element'
import type { Media } from '@module-board/shared/media'

export const elementFormSchema = z.object({
  slug: z.string(),
  type: z.string(),
  text: z.string(),
  color: z.string(),
  image: z.string(),
  objectFit: z.string(),
  objectPosition: z.string(),
  customCss: z.string(),
  rowStart: z.number().int().min(0),
  rowEnd: z.number().int().min(1),
  columnStart: z.number().int().min(0),
  columnEnd: z.number().int().min(1),
  targetBoardId: z.string(),
})

export type ElementFormValues = z.infer<typeof elementFormSchema>

interface ElementFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  element?: BoardElement | null
  defaultPosition?: { row: number; col: number }
  mediaItems?: Media[]
  boards?: Board[]
  onSubmit: (data: ElementFormValues, id?: string) => void
  isPending?: boolean
}

export function ElementForm({
  open,
  onOpenChange,
  element,
  defaultPosition,
  mediaItems = [],
  boards = [],
  onSubmit,
  isPending,
}: ElementFormProps) {
  const isEdit = !!element

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    reset,
  } = useForm<ElementFormValues>({
    resolver: zodResolver(elementFormSchema),
    defaultValues: {
      slug: '', type: 'button', text: '', color: '#6c5ce7', image: '',
      objectFit: 'cover', objectPosition: 'center', customCss: '',
      rowStart: 0, rowEnd: 1, columnStart: 0, columnEnd: 1, targetBoardId: '',
    },
  })

  const type = watch('type')

  useEffect(() => {
    if (!open) return
    if (element) {
      reset({
        slug: element.slug || '',
        type: element.type,
        text: element.text,
        color: element.color || '#6c5ce7',
        image: element.image || '',
        objectFit: element.objectFit || 'cover',
        objectPosition: element.objectPosition || 'center',
        customCss: element.customCss || '',
        rowStart: element.rowStart,
        rowEnd: element.rowEnd,
        columnStart: element.columnStart,
        columnEnd: element.columnEnd,
        targetBoardId: element.targetBoardId || '',
      })
    } else if (defaultPosition) {
      reset({
        slug: '', type: 'button', text: '', color: '#6c5ce7', image: '',
        objectFit: 'cover', objectPosition: 'center', customCss: '',
        rowStart: defaultPosition.row, rowEnd: defaultPosition.row + 1,
        columnStart: defaultPosition.col, columnEnd: defaultPosition.col + 1,
        targetBoardId: '',
      })
    }
  }, [open, element, defaultPosition, reset])

  const [pickerOpen, setPickerOpen] = useState(false)
  const image = watch('image')

  const handleFormSubmit = (data: ElementFormValues) => {
    onSubmit(data, element?.id)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] min-w-2xl max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit element' : 'New element'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(handleFormSubmit)}>
          <FieldGroup>
            <FieldSet>
              <FieldLegend variant="label">General</FieldLegend>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="el-slug">Slug</FieldLabel>
                  <Input id="el-slug" {...register('slug')} />
                </Field>
                <Field>
                  <FieldLabel>Type</FieldLabel>
                  <Controller
                    control={control}
                    name="type"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="button">Button</SelectItem>
                          <SelectItem value="text">Text</SelectItem>
                          <SelectItem value="switch">Switch</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="el-text">Text</FieldLabel>
                  <Textarea id="el-text" {...register('text')} className="max-h-44" />
                </Field>
                {type === 'switch' && boards.length > 0 && (
                  <Field>
                    <FieldLabel>Target board</FieldLabel>
                    <Controller
                      control={control}
                      name="targetBoardId"
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger className="w-full"><SelectValue placeholder="Select a board" /></SelectTrigger>
                          <SelectContent>
                            {boards.map((b) => (
                              <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </Field>
                )}
              </FieldGroup>
            </FieldSet>

            <FieldSeparator />

            <FieldSet>
              <FieldLegend variant="label">Appearance</FieldLegend>
              <FieldGroup>
                <div className="grid grid-cols-2 gap-4">
                  <Field>
                    <FieldLabel htmlFor="el-color">Color</FieldLabel>
                    <Controller name="color" control={control} render={({ field }) => (
                      <ColorPicker value={field.value} onChange={field.onChange} clearable />
                    )} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="el-image">Image</FieldLabel>
                    <div className="flex gap-2">
                      <Input id="el-image" {...register('image')} placeholder="https://..." />
                      <Button type="button" variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
                        <ImageIcon /> Browse
                      </Button>
                    </div>
                  </Field>
                </div>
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
              <FieldLegend variant="label">Position</FieldLegend>
              <FieldGroup>
                <div className="grid grid-cols-2 gap-4">
                  <Field>
                    <FieldLabel htmlFor="el-row-start">Row start</FieldLabel>
                    <Input id="el-row-start" type="number" {...register('rowStart', { valueAsNumber: true })} min={0} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="el-row-end">Row end</FieldLabel>
                    <Input id="el-row-end" type="number" {...register('rowEnd', { valueAsNumber: true })} min={1} />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Field>
                    <FieldLabel htmlFor="el-col-start">Col start</FieldLabel>
                    <Input id="el-col-start" type="number" {...register('columnStart', { valueAsNumber: true })} min={0} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="el-col-end">Col end</FieldLabel>
                    <Input id="el-col-end" type="number" {...register('columnEnd', { valueAsNumber: true })} min={1} />
                  </Field>
                </div>
              </FieldGroup>
            </FieldSet>

            <FieldSeparator />

            <Field>
              <FieldLabel htmlFor="el-custom-css">Custom CSS</FieldLabel>
              <Textarea id="el-custom-css" {...register('customCss')} className="font-mono text-xs" placeholder=":self { ... }" />
              <FieldDescription>Use :self to target this element specifically.</FieldDescription>
            </Field>

            <Field orientation="horizontal">
              <Button type="submit" disabled={isPending}>
                <SaveIcon /> Save
              </Button>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
            </Field>
          </FieldGroup>
        </form>
        <AssetPicker
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          items={mediaItems}
          onSelect={(key) => setValue('image', key)}
        />
      </DialogContent>
    </Dialog>
  )
}
