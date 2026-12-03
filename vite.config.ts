import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'startup-panel-before-styles',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(html, context) {
          if (context.path !== '/index.html') return html
          // A stylesheet in the head would block the first paint and the inline recovery script.
          const styles: string[] = []
          const entry = html.replace(/<link rel="stylesheet"[^>]* href="\.\/assets\/[^"]+\.css"[^>]*>/g, tag => {
            styles.push(tag)
            return tag.replace('rel="stylesheet"', 'rel="preload" as="style"')
          })
          return entry.replace('</body>', () => styles.join('\n') + '\n</body>')
        },
      },
    },
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
})
