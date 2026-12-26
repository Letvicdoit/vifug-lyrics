/**
 * The web app as it ships inside the tablet app: the same React UI, with the
 * Vifug API bundled in and run in the page (see src/embedded/early.ts), SQLite
 * compiled to WebAssembly in place of the native libsql, and Node-only
 * modules replaced by small stand-ins.
 *
 * Build:  bun run build:tablet   (needs local.db: `bun run reseed:local` first)
 */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import path from "path";
import { readFileSync } from "fs";
import { recentChanges } from "./vite/recent-changes";

const tabletVersion: string = JSON.parse(
	readFileSync(path.resolve(__dirname, "../tablet/package.json"), "utf8"),
).version;

const shims = path.resolve(__dirname, "src/embedded/shims");

export default defineConfig({
	plugins: [react(), tailwind()],
	resolve: {
		alias: [
			{ find: /^@\/(.*)$/, replacement: path.resolve(__dirname, "src/web") + "/$1" },
			{ find: /^@libsql\/client(\/.*)?$/, replacement: path.resolve(__dirname, "src/embedded/libsql-sqljs.ts") },
			{ find: /^(node:)?fs\/promises$/, replacement: `${shims}/fs.ts` },
			{ find: /^(node:)?path$/, replacement: `${shims}/path.ts` },
			{ find: /^(node:)?crypto$/, replacement: `${shims}/crypto.ts` },
			{ find: /^@aws-sdk\/(client-s3|s3-request-presigner)$/, replacement: `${shims}/aws.ts` },
			{ find: /^mammoth$/, replacement: `${shims}/mammoth.ts` },
		],
	},
	define: {
		__RECENT_CHANGES__: JSON.stringify(recentChanges()),
		"import.meta.env.VITE_EMBEDDED": JSON.stringify("1"),
		// The version the update check compares against the newest published tablet release.
		"import.meta.env.VITE_TABLET_VERSION": JSON.stringify(tabletVersion),
		// Vite turns `process.env` into `{}` in an app build, so the two values
		// the API needs to see are written in directly.
		"process.env.CHANNEL_STORE": JSON.stringify("memory"),
		"process.env.DATABASE_URL": JSON.stringify("embedded"),
	},
	build: {
		outDir: "dist-tablet",
		emptyOutDir: true,
		target: "es2022",
		chunkSizeWarningLimit: 4000,
		rollupOptions: { input: path.resolve(__dirname, "tablet.html") },
	},
});
