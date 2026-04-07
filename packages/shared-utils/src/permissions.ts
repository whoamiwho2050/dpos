/**
 * Permission checking utilities.
 *
 * These work with flat string arrays (e.g. ['menu.view', 'menu.edit'])
 * as stored in the user session / JWT payload.
 */

/**
 * Check whether the user holds a single required permission.
 */
export function hasPermission(
  userPermissions: string[],
  required: string,
): boolean {
  return userPermissions.includes(required);
}

/**
 * Check whether the user holds **at least one** of the required permissions.
 */
export function hasAnyPermission(
  userPermissions: string[],
  required: string[],
): boolean {
  return required.some((p) => userPermissions.includes(p));
}

/**
 * Check whether the user holds **all** of the required permissions.
 */
export function hasAllPermissions(
  userPermissions: string[],
  required: string[],
): boolean {
  return required.every((p) => userPermissions.includes(p));
}
