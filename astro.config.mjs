import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';
import vercel from '@astrojs/vercel'; // <--- Kiểm tra dòng này

export default defineConfig({
  site: 'https://www.learnlab.vn',
  output: 'server', // <--- ĐỔI TỪ 'static' THÀNH 'server' (Hoặc 'hybrid')
  adapter: vercel(), // <--- Đảm bảo có dòng này
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()]
  },
  integrations: [sitemap()]
});