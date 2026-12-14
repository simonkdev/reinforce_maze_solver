import { defineConfig } from 'vite';
export default defineConfig({
  build: {
    lib: { entry: 'src/trainer.js', formats: ['es'], fileName: () => 'trainer.js' },
  },
});
