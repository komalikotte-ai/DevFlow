import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://devflow:devflow@localhost:5432/devflow',
      JWT_SECRET: 'test-secret-test-secret-123456',
      REDIS_URL: 'redis://localhost:6379',
    },
  },
});
