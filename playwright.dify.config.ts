import { defineConfig } from '@playwright/test';
import base from './playwright.config';
export default defineConfig({
  ...base,
  testDir:'./tests/dify-e2e',
  webServer:{command:'npm run build && npm run start -- --port 3001',url:'http://localhost:3001/api/health',reuseExistingServer:false,timeout:120000,
    env:{APP_MODE:'demo',APP_URL:'http://localhost:3001',DATA_DIR:`./data/dify-e2e-${Date.now()}`,NEXT_DIST_DIR:'.next-e2e',AGENT_PROVIDER:'dify',DIFY_PROJECT_ID:'project-3',DIFY_BASE_URL:'http://127.0.0.1:19871/v1',DIFY_API_KEY:'fixture-only-not-a-real-key',DIFY_APP_TYPE:'chat',DIFY_INPUTS_JSON:'{}'},
  },
});
