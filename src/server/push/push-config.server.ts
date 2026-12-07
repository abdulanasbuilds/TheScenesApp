import "@tanstack/react-start/server-only";
import { resolveWebPushAppConfiguration } from "../../lib/web-push-config";
import { readRuntimeEnv, type RuntimeEnvSource } from "../runtime-env.server";

export { WEB_PUSH_VARIABLES } from "../../lib/web-push-config";
export type { WebPushConfiguration } from "../../lib/web-push-config";

export function readWebPushConfiguration(source: RuntimeEnvSource = readRuntimeEnv()) {
  return resolveWebPushAppConfiguration(source);
}
