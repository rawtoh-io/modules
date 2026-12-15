// The slice of the `ws` package the SDK's WsClient uses, over the browser WebSocket.
type Listener = (arg?: unknown) => void

const unwrap = (event: string, e: Event) =>
  event === "message" ? (e as MessageEvent).data : (e as CloseEvent).code

export default class WebSocketShim {
  private ws: WebSocket

  constructor(url: string) {
    this.ws = new WebSocket(url)
  }

  on(event: string, cb: Listener) {
    this.ws.addEventListener(event, (e) => cb(unwrap(event, e)))
  }

  once(event: string, cb: Listener) {
    this.ws.addEventListener(event, (e) => cb(unwrap(event, e)), { once: true })
  }

  send(data: string) {
    this.ws.send(data)
  }

  close() {
    this.ws.close()
  }

  terminate() {
    this.ws.close()
  }
}
