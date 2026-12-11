import { defineConfig } from 'tsup'

export default defineConfig({
    entry: [
        'src/index.ts',
        'src/wrappers.tsx',
        'src/components/*.tsx',
    ],
    outDir: './dist/',
    clean: true,
    dts: true,
    sourcemap: true,
    // `splitting` should be false, it ensures we are not getting any `chunk-*` files in the output.
    splitting: false,
    format: ['cjs', 'esm'],
    target: 'es2019',
})
