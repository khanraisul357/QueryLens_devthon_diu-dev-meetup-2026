import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In development the Spring Boot server answers /api requests.
    proxy: { '/api': 'http://localhost:8080' },
  },
});
