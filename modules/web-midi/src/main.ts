// Same module as module-local-midi, from a browser tab: Web MIDI in, hub
// events out, midi.* methods back to the device. No backend: identity and
// port choice live in localStorage.

import { enroll, HubConnection, type RawtohIdentity } from "@rawtoh/module-sdk"
import { JSONRPCErrorException } from "json-rpc-2.0"
import { decode, encode, EVENTS, InvalidParams, METHODS } from "./midi"

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const inputSel = $<HTMLSelectElement>("input")
const outputSel = $<HTMLSelectElement>("output")
const apiUrl = $<HTMLInputElement>("api-url")
const wsUrl = $<HTMLInputElement>("ws-url")
const statusEl = $("status")
const logEl = $("log")

// ponytail: the private key sits in localStorage, readable by any script on
// this origin. Fine for a static page with no third-party scripts.
const store = {
  get: (key: string) => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set: (key: string, value: string | null) => {
    try {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
    } catch {}
  },
}

function log(line: string) {
  logEl.textContent = `${new Date().toLocaleTimeString()} ${line}\n${logEl.textContent}`.slice(0, 10_000)
}

apiUrl.value = store.get("apiUrl") || "https://app.rawtoh.io"
apiUrl.onchange = () => store.set("apiUrl", apiUrl.value)
wsUrl.value = store.get("wsUrl") || "wss://rpc.rawtoh.io"
wsUrl.onchange = () => {
  store.set("wsUrl", wsUrl.value)
  connect()
}

// ── MIDI ──────────────────────────────────────────────────────────────

let access: MIDIAccess
let hub: HubConnection | null = null

function fillPorts(sel: HTMLSelectElement, ports: MIDIPort[], key: string) {
  const wanted = sel.value || store.get(key)
  sel.replaceChildren(
    ...ports.map((p) => new Option(p.name ?? p.id, p.id, false, p.id === wanted))
  )
}

function refreshPorts() {
  fillPorts(inputSel, [...access.inputs.values()], "input")
  fillPorts(outputSel, [...access.outputs.values()], "output")
  for (const input of access.inputs.values())
    input.onmidimessage = input.id === inputSel.value ? onMessage : null
}

function onMessage(e: MIDIMessageEvent) {
  const decoded = e.data && decode(e.data)
  if (!decoded) return
  log(`→ ${decoded[0]} ${JSON.stringify(decoded[1])}`)
  hub?.emit(decoded[0], decoded[1])
}

inputSel.onchange = () => {
  store.set("input", inputSel.value)
  refreshPorts()
}
outputSel.onchange = () => store.set("output", outputSel.value)

try {
  access = await navigator.requestMIDIAccess({ sysex: true }).catch(() => navigator.requestMIDIAccess())
  access.onstatechange = refreshPorts
  refreshPorts()
} catch (err) {
  log(`Web MIDI unavailable (Chrome, Edge or Firefox over https/localhost): ${err}`)
}

// ── Hub ───────────────────────────────────────────────────────────────

function connect() {
  hub?.stop()
  hub = null
  const saved = store.get("identity")
  $("enroll").hidden = !!saved
  if (!saved) {
    statusEl.textContent = "not enrolled"
    return
  }
  const identity = JSON.parse(saved) as RawtohIdentity
  const conn = new HubConnection({
    url: wsUrl.value,
    identity,
    label: "web-midi",
    onOpen(client, h) {
      client.rpc.addMethod("ping", () => "pong")
      client.rpc.addMethod("event.subscribe", (params: unknown) => {
        const name = Array.isArray(params) ? params[0] : null
        if (!EVENTS.includes(name)) return null
        const id = crypto.randomUUID()
        h.subscriptions.set(id, name)
        return id
      })
      client.rpc.addMethod("event.unsubscribe", (params: unknown) => {
        if (Array.isArray(params)) h.subscriptions.delete(params[0])
        return true
      })
      for (const method of METHODS)
        client.rpc.addMethod(method, (params: unknown) => send(method, params))
    },
    onStatus(connected, reason) {
      statusEl.textContent = connected ? "connected" : reason ? `refused (${reason})` : "reconnecting…"
    },
  })
  hub = conn
  statusEl.textContent = "connecting…"
  conn.start().catch((err) => {
    statusEl.textContent = "connection failed"
    log(`hub: ${err.message}`)
  })
}

function send(method: string, params: unknown) {
  let bytes: number[]
  try {
    bytes = encode(method, (params ?? {}) as Record<string, unknown>)
  } catch (err) {
    if (err instanceof InvalidParams) throw new JSONRPCErrorException(err.message, -32602)
    throw err
  }
  const out = access?.outputs.get(outputSel.value)
  if (!out) throw new JSONRPCErrorException("no MIDI output port", -32603)
  out.send(bytes)
  log(`← ${method} ${JSON.stringify(params)}`)
  return { ok: true }
}

$("enroll-btn").onclick = async () => {
  try {
    const { instanceId, privateKey, instanceName } = await enroll(apiUrl.value, $<HTMLInputElement>("token").value)
    store.set("identity", JSON.stringify({ instanceId, privateKey }))
    log(`enrolled as ${instanceName}`)
    connect()
  } catch (err) {
    log(`enroll: ${(err as Error).message}`)
  }
}

$("forget").onclick = () => {
  store.set("identity", null)
  connect()
}

connect()
