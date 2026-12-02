import { fileURLToPath } from "url"
import { defineConfig } from "vitest/config"

// RTF dates are rendered with local-time getters: pin the timezone so outputs are stable (workers inherit it)
process.env.TZ = "UTC"

export default defineConfig({
  // Same JSX setup as tsconfig.json, but always the production transform (the runtime has no jsx-dev-runtime),
  // and with namespaced tags allowed since the OOXML renderer is written with <w:p>-style elements
  oxc: {
    jsx: { runtime: "automatic", importSource: "rtfbuilder-jsx-runtime", development: false, throwIfNamespace: false },
  },
  resolve: {
    alias: {
      // Use the runtime sources directly, so tests do not depend on a built jsx-runtime/dist
      "rtfbuilder-jsx-runtime/jsx-runtime": fileURLToPath(new URL("./jsx-runtime/jsx-runtime.ts", import.meta.url)),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["lib/**"],
      reporter: ["text", "html"],
    },
  },
})
