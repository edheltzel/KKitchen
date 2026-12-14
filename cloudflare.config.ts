import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "kriskitchen",
		compatibilityDate: "2026-10-25",
		compatibilityFlags: ["global_fetch_strictly_public"],
		entrypoint: "@astrojs/cloudflare/entrypoints/server",
		workersDev: true,
		access: {
			dev: {
				aud: "local",
				identity: { email: "ed@local" },
			},
		},
		env: {
			KK_DATA: bindings.text(process.env.KK_DATA ?? ""),
			ACCESS_TEAM: bindings.text("rdmcrew.cloudflareaccess.com"),
			ACCESS_AUD: bindings.text("8212e93104f60f6bef69e4f9896f173877724b7741b7a4a6fc9b67e47f88e1a7"),
			DB: bindings.d1({ name: "kris-kitchen", id: "d23c0fad-ba58-436f-a78e-fbb1c463abe7" }),
			RECIPES: bindings.r2({ name: "kris-kitchen-recipes" }),
			SESSION: bindings.kv({ id: "b9928de7333c417d89f43d39f096f029" }),
		},
	},
});
