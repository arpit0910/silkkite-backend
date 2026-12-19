import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // dist/ is tracked for deployment; compiled tests must not run a second time.
    exclude: [...configDefaults.exclude, 'dist/**'],
  },
});
