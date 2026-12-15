import { expect, test } from "bun:test"
import manifest from "../manifest.json"
import { decode, encode, EVENTS, METHODS } from "./midi"

test("encode then decode round-trips", () => {
  for (const [method, params] of [
    ["midi.note", { channel: 16, note: 60, velocity: 100 }],
    ["midi.cc", { channel: 1, controller: 7, value: 127 }],
    ["midi.pitch_bend", { channel: 3, value: -8192 }],
    ["midi.pitch_bend", { channel: 3, value: 8191 }],
  ] as const) {
    const [event, payload] = decode(new Uint8Array(encode(method, params)))!
    expect(event).toBe(method)
    delete payload.on
    expect(payload).toEqual(params)
  }
  expect(decode(new Uint8Array([0x90, 60, 0]))![1].on).toBe(false)
  expect(() => encode("midi.cc", { channel: 0, controller: 1, value: 1 })).toThrow()
  expect(() => encode("midi.raw", { bytes: [256] })).toThrow()
  expect(encode("midi.raw", { bytes: [0xf8] })).toEqual([0xf8])
})

test("manifest matches the codec", () => {
  expect(manifest.methods.map((m) => m.name)).toEqual([...METHODS])
  expect(manifest["x-events"].map((e) => e.name)).toEqual([...EVENTS])
})
