export * from "./behavior.js";
export * from "./data.js";
export * from "./domain.js";
export * from "./interface.js";
export * from "./runtime.js";
export * from "./security.js";
export * from "./state.js";
export * from "./advanced.js";

import { behaviorStubKinds } from "./behavior.js";
import { dataStubKinds } from "./data.js";
import { domainStubKinds } from "./domain.js";
import { interfaceStubKinds } from "./interface.js";
import { runtimeStubKinds } from "./runtime.js";
import { stateStubKinds } from "./state.js";

export const stubNodeKinds = [
  ...domainStubKinds,
  ...dataStubKinds,
  ...behaviorStubKinds,
  ...interfaceStubKinds,
  ...stateStubKinds,
  ...runtimeStubKinds,
] as const;

export const layerStubNodeSchemas = [] as const;
