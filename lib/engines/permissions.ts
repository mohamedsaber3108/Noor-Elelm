import { CATALOGUE, can, type PermissionKey } from "@/lib/rbac";
import type { Engine } from "./types";

export type PermissionsEngine = Engine & {
  can: (role: string, permission: PermissionKey) => boolean;
  catalogue: () => typeof CATALOGUE;
};

/** Permissions engine. A thin face on lib/rbac.ts: same can(), same catalogue, no new rules. */
export function createPermissionsEngine(): PermissionsEngine {
  return {
    name: "permissions",
    description: "Roles and permissions (lib/rbac.ts).",
    version: "0.1.0",
    enabled: true,
    health: { last_ok_at: null, last_error: null, last_error_at: null },
    setup() { /* no events yet; role changes will be listened to here */ },
    can,
    catalogue: () => Object.freeze({ ...CATALOGUE }) as typeof CATALOGUE,
  };
}
