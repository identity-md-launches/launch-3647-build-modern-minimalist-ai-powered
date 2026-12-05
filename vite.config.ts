import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * The page metadata names the engine honestly: until the operator sets
 * VITE_AGENT_INFERENCE_URL, the build is labelled a quantitative research preview.
 */
function metadata(mode: string): Plugin {
  const env = loadEnv(mode, ".", "VITE_");
  const ai = (env.VITE_AGENT_INFERENCE_URL ?? "").trim().startsWith("https://");
  const values: Record<string, string> = ai
    ? {
        QUORUM_TITLE: "Quorum · AI market assessments from a multi-model agent swarm",
        QUORUM_OG_TITLE: "Quorum · A ten-agent AI market report",
        QUORUM_DESCRIPTION: "Search any stock, crypto, ETF, forex pair or commodity, pick a horizon and get an institutional-style report from ten specialist agents on separate AI models, with scenario paths and a PDF.",
      }
    : {
        QUORUM_TITLE: "Quorum · Multi-agent market reports, quantitative research preview",
        QUORUM_OG_TITLE: "Quorum · Quantitative research preview of a ten-agent market report",
        QUORUM_DESCRIPTION: "Quantitative research preview: search any stock, crypto, ETF, forex pair or commodity, pick a horizon and get a report from ten rule-based specialist agents, with timestamped data, scenario paths and a PDF.",
      };
  return {
    name: "quorum-metadata",
    transformIndexHtml: (html) => html.replace(/%(QUORUM_[A-Z_]+)%/g, (m, k: string) => values[k] ?? m),
  };
}

// base "./" keeps every asset URL relative, so the export works from an IPFS
// gateway subpath, an ENS name or any static host.
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [react(), metadata(mode)],
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 900 },
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
}) as never);
