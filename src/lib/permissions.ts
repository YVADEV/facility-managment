import { AppError } from '@/lib/errors.ts'
import type { OrganizationMember, Role } from '@/types/domain.ts'

export type Action =
  | 'read'
  | 'write_finance'
  | 'write_maintenance'
  | 'write_documents'
  | 'write_operations'
  | 'manage_properties'
  | 'manage_users'
  | 'manage_org'

const MANAGER_ACTIONS: Action[] = ['read', 'write_finance', 'write_maintenance', 'write_documents', 'write_operations']

export function propertyInScope(member: Pick<OrganizationMember, 'role' | 'propertyIds'>, propertyId?: string | null): boolean {
  if (!propertyId) return true
  if (member.role === 'owner') return true
  return (member.propertyIds ?? []).includes(propertyId)
}

export function can(member: Pick<OrganizationMember, 'role' | 'propertyIds'>, action: Action, propertyId?: string | null): boolean {
  if (!propertyInScope(member, propertyId)) return false
  if (member.role === 'owner') return true
  if (member.role === 'viewer') return action === 'read'
  return MANAGER_ACTIONS.includes(action)
}

export function assertCan(member: Pick<OrganizationMember, 'role' | 'propertyIds'>, action: Action, propertyId?: string | null): void {
  if (!can(member, action, propertyId)) {
    throw new AppError('forbidden', 'Nu ai acces la această acțiune.')
  }
}

export function visiblePropertyIds(member: Pick<OrganizationMember, 'role' | 'propertyIds'>, allIds: string[]): string[] {
  if (member.role === 'owner') return allIds
  const allowed = new Set(member.propertyIds ?? [])
  return allIds.filter((id) => allowed.has(id))
}

export function roleRank(role: Role): number {
  if (role === 'owner') return 3
  if (role === 'manager') return 2
  return 1
}
