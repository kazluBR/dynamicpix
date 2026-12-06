import { defineConfig } from 'vite'

// Vite library mode: generates ESM + CJS + UMD from src/index.ts.
// emptyOutDir is disabled so the declarations emitted by `tsc` into
// dist/ (see the `build` script) are not wiped by the bundler step.
export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: {
      entry: 'src/index.ts',
      name: 'DynamicPix',
      formats: ['es', 'cjs', 'umd'],
      fileName: (format: string): string => `dynamicpix.${format}.js`
    }
  }
})
