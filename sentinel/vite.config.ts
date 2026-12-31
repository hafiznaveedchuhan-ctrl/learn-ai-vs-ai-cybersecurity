import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

// cf dev and cf build use this, with the Worker from cloudflare.config.ts.
export default defineConfig({
	plugins: [cloudflare()],
});
