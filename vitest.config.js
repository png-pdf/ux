import {defineConfig} from 'vitest/config';
export default defineConfig({
 // Component tests use mocks only; never load the project's real .env files.
 envDir:false,
 test:{environment:'jsdom',include:['tests/**/*.test.jsx'],setupFiles:['./tests/dom-setup.js']},
});
