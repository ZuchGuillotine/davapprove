import { defineConfig } from "vitest/config";
import { createRequire } from "node:module";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react(), {
    name: "davapprove-coverage",
    transformIndexHtml(html) {
      if (!html.includes("<!--county-")) return html;
      const require = createRequire(import.meta.url);
      const data = require("../bid-assistant/data/data.js");
      const { PROJECT_TYPES } = require("../bid-assistant/lib/engine.js");
      const names = data.meta.jurisdictions.filter((county: { available: boolean }) => county.available)
        .map((county: { name: string }) => county.name.replace(/, WA$/, ""));
      const projects = Object.values(PROJECT_TYPES) as { label: string }[];
      const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
      const rows = (labels: string[]) => labels.map(label => `<li>${escape(label)}</li>`).join("");
      return html.replace("<!--county-names-->", escape(new Intl.ListFormat("en-US").format(names)))
        .replace("<!--county-rows-->", rows(names))
        .replace("<!--project-rows-->", rows(projects.map(project => project.label)));
    },
  }],
  build: { rolldownOptions: { input: ["index.html", "public-home.html", "public-coverage.html"] } },
  server: { host: "127.0.0.1", proxy: { "/api": "http://127.0.0.1:8000" } },
  // Existing suites exercise the project workflow; beta (flag off) behaviour is tested with vi.stubEnv.
  test: { environment: "jsdom", setupFiles: "./src/test-setup.ts", css: false, env: { VITE_FEATURE_PROJECTS: "true" } },
});
