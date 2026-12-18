import { Permission, Role } from '../models/index.js';
import { PERMISSION_CATALOG, DEFAULT_ROLE_DEFINITIONS } from '../config/permissions.js';

/**
 * Ensures the global permission catalog and system roles exist in MongoDB.
 */
export async function ensurePermissionsAndRoles() {
  for (const perm of PERMISSION_CATALOG) {
    await Permission.updateOne({ key: perm.key }, { $set: perm }, { upsert: true });
  }

  const rolesMap = {};
  for (const def of DEFAULT_ROLE_DEFINITIONS) {
    const role = await Role.findOneAndUpdate(
      { organizationId: null, slug: def.slug },
      {
        $set: {
          name: def.name,
          description: def.description,
          isSystem: true,
          permissions: def.permissions,
        },
      },
      { upsert: true, new: true }
    );
    rolesMap[def.slug] = role;
  }

  return rolesMap;
}
