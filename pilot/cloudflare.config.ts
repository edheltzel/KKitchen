import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "kriskitchen-recipe-pilot",
		entrypoint: "./src/worker.ts",
		compatibilityDate: "2026-10-25",
		compatibilityFlags: ["nodejs_compat"],
		workersDev: false,
		env: {
			DB: bindings.d1({ name: "kriskitchen-recipe-pilot", id: "local-recipe-pilot" }),
			MEDIA: bindings.r2({ name: "kriskitchen-recipe-pilot-media" }),
			SESSION: bindings.kv({ id: "local-recipe-pilot-session" }),
			PILOT_SECRET: bindings.text("local-pilot"),
			PILOT_IDENTITIES: bindings.text("editor@pilot.test,previewer@pilot.test"),
			PILOT_EDITORS: bindings.text("editor@pilot.test"),
			PILOT_IMPORT_SECRET: bindings.secret(),
			PILOT_EDITOR_SECRET: bindings.secret(),
		},
	},
});
