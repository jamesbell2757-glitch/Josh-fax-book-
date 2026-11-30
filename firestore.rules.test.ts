/**
 * Payload-First Security TDD specification for Josh FX Book Firestore rules.
 * Documents the 12 adversarial test cases (Dirty Dozen) expected to return PERMISSION_DENIED.
 */

export interface SecurityTestCase {
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  authUid: string | null;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    name: '1. Cross-tenant UserProfile read',
    path: '/users/userA',
    operation: 'get',
    authUid: 'userB',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Cross-tenant TradeEntry list',
    path: '/users/userA/trades',
    operation: 'list',
    authUid: 'userB',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Identity spoofing on trade create',
    path: '/users/userA/trades/t1',
    operation: 'create',
    authUid: 'userA',
    emailVerified: true,
    payload: { id: 't1', userId: 'userB', pair: 'XAUUSD' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Shadow field injection on trade create',
    path: '/users/userA/trades/t1',
    operation: 'create',
    authUid: 'userA',
    emailVerified: true,
    payload: { id: 't1', userId: 'userA', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Unverified email write attempt',
    path: '/users/userA/trades/t1',
    operation: 'create',
    authUid: 'userA',
    emailVerified: false,
    payload: { id: 't1', userId: 'userA' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. ID poisoning with invalid characters',
    path: '/users/userA/trades/bad$id',
    operation: 'create',
    authUid: 'userA',
    emailVerified: true,
    payload: { id: 'bad$id', userId: 'userA' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Client-forged timestamp on create',
    path: '/users/userA/trades/t1',
    operation: 'create',
    authUid: 'userA',
    emailVerified: true,
    payload: { id: 't1', userId: 'userA', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Immutable field mutation on update',
    path: '/users/userA/trades/t1',
    operation: 'update',
    authUid: 'userA',
    emailVerified: true,
    payload: { id: 't2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Invalid enum value poisoning',
    path: '/users/userA/trades/t1',
    operation: 'update',
    authUid: 'userA',
    emailVerified: true,
    payload: { pair: 'INVALID', grade: 'S++' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Unbounded confluences array exhaustion',
    path: '/users/userA/trades/t1',
    operation: 'create',
    authUid: 'userA',
    emailVerified: true,
    payload: { confluences: ['1', '2', '3', '4', '5', '6'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Oversized notes / screenshot payload',
    path: '/users/userA/trades/t1',
    operation: 'create',
    authUid: 'userA',
    emailVerified: true,
    payload: { notes: 'x'.repeat(2500) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. User profile deletion attempt',
    path: '/users/userA',
    operation: 'delete',
    authUid: 'userA',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
];
