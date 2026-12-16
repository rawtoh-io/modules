import { useState } from 'react'
import { CustomPicker, type ColorResult } from 'react-color'
import { Saturation as _Saturation, Hue as _Hue, EditableInput } from 'react-color/lib/components/common'

// react-color types are incomplete for common components used with CustomPicker
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Saturation = _Saturation as any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Hue = _Hue as any
import { XIcon } from 'lucide-react'
import { Popover, PopoverArrow, PopoverContent, PopoverTrigger } from './popover'
import { Button } from './button'

// 10 hue families × 6 shades (100/200/300/400/500/600/700/800/900), rainbow order + neutrals
const TAILWIND_COLORS = [
  // 100
  '#fee2e2', '#ffedd5', '#fef9c3', '#dcfce7', '#ccfbf1',
  '#e0f2fe', '#dbeafe', '#e0e7ff', '#f3e8ff', '#fce7f3',
  // 200
  '#fecaca', '#fed7aa', '#fef08a', '#bbf7d0', '#99f6e4',
  '#bae6fd', '#bfdbfe', '#c7d2fe', '#e9d5ff', '#fbcfe8',
  // 300
  '#fca5a5', '#fdba74', '#fde047', '#86efac', '#5eead4',
  '#7dd3fc', '#93c5fd', '#a5b4fc', '#d8b4fe', '#f9a8d4',
  // 500
  '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6',
  '#0ea5e9', '#3b82f6', '#6366f1', '#a855f7', '#ec4899',
  // 700
  '#b91c1c', '#c2410c', '#a16207', '#15803d', '#0f766e',
  '#0369a1', '#1d4ed8', '#4338ca', '#7e22ce', '#be185d',
  // 900
  '#7f1d1d', '#7c2d12', '#713f12', '#14532d', '#134e4a',
  '#0c4a6e', '#1e3a8a', '#312e81', '#581c87', '#831843',
  // neutrals
  '#ffffff', '#e5e5e5', '#d4d4d4', '#a3a3a3', '#737373',
  '#525252', '#404040', '#262626', '#171717', '#000000',
]

const SWATCH_COLS = 10

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function InnerPicker(props: any) {
  const { hex, hsl, hsv, onChange } = props

  const handleSwatchClick = (color: string) => {
    onChange?.({ hex: color, source: 'hex' })
  }

  return (
    <div className="flex flex-col gap-2 p-3 w-85">
      <div className="relative h-35 rounded overflow-hidden">
        <Saturation hsl={hsl!} hsv={hsv!} onChange={onChange!} />
      </div>
      <div className="relative h-3 rounded overflow-hidden">
        <Hue hsl={hsl!} onChange={onChange!} />
      </div>
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${SWATCH_COLS}, 1fr)` }}>
        {TAILWIND_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className="w-full aspect-square rounded-sm cursor-pointer border border-white/10 hover:scale-125 transition-transform"
            style={{ backgroundColor: c }}
            onClick={() => handleSwatchClick(c)}
          />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <div
          className="w-8 h-8 rounded border border-white/10 shrink-0"
          style={{ backgroundColor: hex }}
        />
        <EditableInput
          label=""
          value={hex}
          onChange={onChange!}
          style={{
            input: {
              width: '100%',
              fontSize: '13px',
              fontFamily: 'monospace',
              padding: '4px 8px',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '6px',
              background: 'transparent',
              color: 'inherit',
            },
          }}
        />
      </div>
    </div>
  )
}

const CustomColorPicker = CustomPicker(InnerPicker)

interface ColorPickerProps {
  value?: string
  onChange?: (color: string) => void
  clearable?: boolean
  className?: string
}

function ColorPicker({ value = '#000000', onChange, clearable, className }: ColorPickerProps) {
  const [open, setOpen] = useState(false)
  const hasValue = !!value

  const handleChange = (result: ColorResult) => {
    onChange?.(result.hex)
  }

  return (
    <div className="flex items-center gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className={`min-w-0 flex-1 p-1 ${className ?? ''}`}
            style={{ backgroundColor: hasValue ? value : undefined }}
          >
            {!hasValue && <span className="text-xs text-muted-foreground">None</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0 border-none shadow-none bg-background">
          <PopoverArrow />
          <CustomColorPicker color={value || '#000000'} onChange={handleChange} />
        </PopoverContent>
      </Popover>
      {clearable && hasValue && (
        <Button type="button" variant="ghost" size="icon" className="shrink-0" onClick={() => onChange?.('')}>
          <XIcon />
        </Button>
      )}
    </div>
  )
}

export { ColorPicker }
