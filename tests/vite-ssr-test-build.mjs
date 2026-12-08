import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build as viteBuild } from 'vite'

// These Node suites write the entry source to an arbitrary temporary .mjs
// path. Keep that SSR test artifact self-contained. The independent production
// bundle test and browser checks exercise actual separate chunks.
export function buildSsrFixture(config) {
  return viteBuild({
    ...config,
    build: {
      ...config.build,
      rolldownOptions: {
        ...config.build.rolldownOptions,
        output: { ...config.build.rolldownOptions?.output, codeSplitting: false },
      },
    },
  })
}

// Assemble the normal fixture entry with no live service or shared module state.
export async function loadAppFixture(temp, filename, { decisionIntake, dev = false } = {}) {
  const result = await buildSsrFixture({
    configFile: false,
    logLevel: 'silent',
    define: {
      'import.meta.env.DEV': JSON.stringify(dev),
      ...(decisionIntake === undefined ? {} : { 'import.meta.env.VITE_DECISION_INTAKE_ENABLED': JSON.stringify(String(decisionIntake)) }),
      'import.meta.env.VITE_SUPABASE_URL': '"https://api.test"',
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '"test-key"',
    },
    build: { ssr: 'tests/entry.ts', write: false, minify: false },
  })
  const chunk = result.output.find(item => item.type === 'chunk' && item.isEntry)
  const file = resolve(temp, filename)
  await writeFile(file, chunk.code)
  return import(pathToFileURL(file).href)
}
