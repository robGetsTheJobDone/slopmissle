import { readFileSync } from "node:fs";
import { compile } from "@slopmissle/dsl";
import { lowerToUi } from "@slopmissle/ui";
const app = compile(readFileSync("examples/restaurant/app.slop", "utf8"));
const ui = lowerToUi(app);
const surface = ui.surfaces.find((s) => s.kind === "view" && s.name === "RestaurantList")!;
console.log(JSON.stringify(surface.nodes, (k, v) => k === "dependencies" || k === "value" && v?.kind ? undefined : v, 1).slice(0, 2500));
