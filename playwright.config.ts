import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'./tests/e2e',fullyParallel:false,workers:1,timeout:60000,
  use:{baseURL:'http://localhost:3001',headless:true,channel:'msedge',trace:'retain-on-failure'},
  webServer:{command:'npm run build && npm run start -- --port 3001',url:'http://localhost:3001/api/health',reuseExistingServer:false,timeout:120000,env:{AGENT_PROVIDER:'mock',APP_URL:'http://localhost:3001',DATA_DIR:`./data/e2e-${Date.now()}`,NEXT_DIST_DIR:'.next-e2e'}},
  reporter:[['list']],
});
