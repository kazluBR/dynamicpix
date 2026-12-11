import { defineConfig } from 'vite'

// Vite library mode: generates ESM + CJS + UMD from src/index.ts.
// The `build` script runs this first (emptying dist/), then emits the
// type declarations with `tsc -p tsconfig.build.json`.
// File extensions are explicit (.mjs/.cjs) because the package is
// `"type": "module"`: a CommonJS bundle named `.js` would be loaded
// as ESM by Node and fail. The UMD bundle keeps `.umd.js` for direct
// <script>/CDN use, exposing the `DynamicPix` global.
export default defineConfig({
  build: {
    lib: {
      entry: 'src/index.ts',
      name: 'DynamicPix',
      formats: ['es', 'cjs', 'umd'],
      fileName: (format: string): string => {
        if (format === 'es') return 'dynamicpix.mjs'
        if (format === 'cjs') return 'dynamicpix.cjs'
        return 'dynamicpix.umd.js'
      },
    },
  },
})
