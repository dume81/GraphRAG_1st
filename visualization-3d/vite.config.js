import { defineConfig } from 'vite';
import { configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// /api 요청은 로컬 개발 시 server/localServer.js(8787)로 프록시된다.
// Vercel 배포 시에는 같은 출처의 /api/graph Function이 직접 응답하므로 프록시가 필요 없다.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
  test: {
    // 원복용 스냅샷(_backup) 안의 테스트가 중복 실행되지 않게 제외한다.
    exclude: [...configDefaults.exclude, '_backup/**'],
  },
});
