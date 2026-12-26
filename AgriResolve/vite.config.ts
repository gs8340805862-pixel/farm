import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'firebase-auth',
              test: /node_modules[\\/](?:firebase|@firebase)[\\/]auth[\\/]/,
              priority: 30,
              minSize: 30 * 1024,
            },
            {
              name: 'firebase-firestore',
              test: /node_modules[\\/](?:firebase|@firebase)[\\/]firestore[\\/]/,
              priority: 30,
              minSize: 30 * 1024,
            },
            {
              name: 'firebase-functions',
              test: /node_modules[\\/](?:firebase|@firebase)[\\/]functions[\\/]/,
              priority: 30,
              minSize: 20 * 1024,
            },
            {
              name: 'firebase',
              test: /node_modules[\\/](?:firebase|@firebase)[\\/]/,
              priority: 20,
              minSize: 30 * 1024,
            },
            {
              name: 'react',
              test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
              priority: 10,
              minSize: 30 * 1024,
            },
          ],
        },
      },
    },
  },
})
