// MIDI ⇄ JSON, same contract as module-local-midi. Channels are 1-16.

export const EVENTS = ["midi.note", "midi.cc", "midi.pitch_bend"] as const
export const METHODS = ["midi.note", "midi.cc", "midi.pitch_bend", "midi.raw"] as const

/** One incoming message → [event, payload]; clock, SysEx, aftertouch… are dropped. */
export function decode(msg: Uint8Array): [string, Record<string, unknown>] | null {
  const [status, a, b] = msg
  if (status === undefined || a === undefined || b === undefined) return null
  const channel = (status & 0x0f) + 1
  switch (status & 0xf0) {
    case 0x90:
      return ["midi.note", { channel, note: a, velocity: b, on: b > 0 }]
    case 0x80:
      return ["midi.note", { channel, note: a, velocity: b, on: false }]
    case 0xb0:
      return ["midi.cc", { channel, controller: a, value: b }]
    case 0xe0:
      return ["midi.pitch_bend", { channel, value: ((b << 7) | a) - 8192 }]
  }
  return null
}

export class InvalidParams extends Error {}

function int(params: Record<string, unknown>, key: string, min: number, max: number): number {
  const v = params[key]
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max)
    throw new InvalidParams(`${key}: integer ${min}..=${max}`)
  return v
}

/** Method call → bytes for the output port. */
export function encode(method: string, params: Record<string, unknown>): number[] {
  const channel = () => int(params, "channel", 1, 16) - 1
  const byte = (key: string) => int(params, key, 0, 127)
  switch (method) {
    case "midi.note":
      return [0x90 | channel(), byte("note"), byte("velocity")]
    case "midi.cc":
      return [0xb0 | channel(), byte("controller"), byte("value")]
    case "midi.pitch_bend": {
      const v = int(params, "value", -8192, 8191) + 8192
      return [0xe0 | channel(), v & 0x7f, v >> 7]
    }
    case "midi.raw": {
      const bytes = params.bytes
      const ok = (b: unknown) => Number.isInteger(b) && (b as number) >= 0 && (b as number) <= 255
      if (!Array.isArray(bytes) || bytes.length === 0 || !bytes.every(ok))
        throw new InvalidParams("bytes: non-empty array of 0..=255")
      return bytes
    }
  }
  throw new Error(`Method not found: ${method}`)
}
