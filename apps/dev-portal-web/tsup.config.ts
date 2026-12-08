import { defineConfig } from 'tsup'

export default defineConfig({
    clean: true,
    format: 'cjs',
    outDir: 'bin/dist',
    entry: ['bin/ts/*.ts'],
})