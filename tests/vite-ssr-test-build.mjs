import { build as viteBuild } from 'vite'

// These Node suites write the entry source to an arbitrary temporary .mjs
// path. Keep that SSR test artifact self-contained. The independent production
// bundle test and browser checks exercise actual separate chunks.
export function build(config) {
  return viteBuild({
    ...config,
    build: {
      ...config.build,
      rollupOptions: {
        ...config.build.rollupOptions,
        output: { ...config.build.rollupOptions?.output, inlineDynamicImports: true },
      },
    },
  })
}
