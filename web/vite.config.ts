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
      const counties = data.meta.jurisdictions.filter((county: { available: boolean }) => county.available) as { id: string; name: string }[];
      const names = counties.map(county => county.name.replace(/, WA$/, ""));
      const projects = Object.values(PROJECT_TYPES) as { label: string }[];
      const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
      const rows = (labels: string[]) => labels.map(label => `<li>${escape(label)}</li>`).join("");
      if (html.includes("<!--county-rows-->")) {
        const kitsap = require("../bid-assistant/packs/wa-kitsap.js");
        const { regions } = require("../bid-assistant/data/regions.js");
        const population: Record<string, number> = require("./county-populations-2026.json");
        const municipalities = new Set<string>();
        const directory = [...counties].sort((a,b) => a.name.localeCompare(b.name)).map(({id,name}) => {
          const county = escape(name.replace(/, WA$/, ""));
          const profiles = id === kitsap.id ? null : require("../bid-assistant/" + regions[id].url).region.profiles;
          if (id !== kitsap.id && !profiles?.County) throw new Error("Check unincorporated coverage for " + id);
          const cities: string[] = profiles ? Object.keys(profiles).filter(key => key !== "County") : [...kitsap.municipalities];
          cities.forEach(city => municipalities.add(city));
          const residents = population[id]?.toLocaleString("en-US");
          const populationLine = residents ? `<p class="population">Population: ${residents}</p>` : "";
          return `<article id="${id}">
            <div class="county"><h3>${county}</h3>${populationLine}</div>
            <div><h4>Supported cities and towns (${cities.length})</h4><p>${cities.sort().map(escape).join(", ")}</p></div>
            <div><h4>Unincorporated areas</h4><p>${county} screening</p></div>
          </article>`;
        });
        html = html.replace("<!--county-rows-->", directory.join(""))
          .replace("<!--coverage-total-->", `${counties.length} Washington counties and ${municipalities.size} cities and towns`);
      }
      return html.replace("<!--county-names-->", escape(new Intl.ListFormat("en-US").format(names)))
        .replace("<!--project-rows-->", rows(projects.map(project => project.label)));
    },
  }],
  build: { rolldownOptions: { input: ["index.html", "public-home.html", "public-coverage.html"] } },
  server: { host: "127.0.0.1", proxy: { "/api": "http://127.0.0.1:8000" } },
  // Existing suites exercise the project workflow; beta (flag off) behaviour is tested with vi.stubEnv.
  test: { environment: "jsdom", setupFiles: "./src/test-setup.ts", css: false, env: { VITE_FEATURE_PROJECTS: "true" } },
});
