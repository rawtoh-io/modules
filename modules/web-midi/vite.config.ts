import { fileURLToPath } from "node:url"
import { defineConfig } from "vite"

export default defineConfig({
  resolve: {
    alias: {
      // The SDK targets Node: swap `ws` for the browser socket.
      ws: fileURLToPath(new URL("src/ws-shim.ts", import.meta.url)),
    },
  },
  define: { "process.env": "{}" },
})
