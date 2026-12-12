import { defineConfig } from 'vite';

// GitHub Pages ではリポジトリ名のサブパスで配信されるため相対パスでビルドする
export default defineConfig({
  base: './',
});
