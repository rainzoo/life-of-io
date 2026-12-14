// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
	integrations: [react()],
	vite: {
		plugins: [tailwindcss()],
		build: {
			// Vite 8/Lightning CSS drops vendor prefixes for `esnext` targets;
			// pin Vite's default browser targets to preserve them (Astro v7 guide).
			cssTarget: ["chrome111", "edge111", "firefox114", "safari16.4", "ios16.4"],
		},
	},
});
