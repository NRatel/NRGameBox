import { copyFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const levelFile = fileURLToPath(new URL('./data/levels.json', import.meta.url))

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'copy-level-data',
      apply: 'build',
      async writeBundle({ dir }) {
        const dataDir = join(dir, 'data')
        await mkdir(dataDir, { recursive: true })
        await copyFile(levelFile, join(dataDir, 'levels.json'))
      },
    },
  ],
})
