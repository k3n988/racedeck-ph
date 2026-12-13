import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  loadAuthContext: vi.fn(),
  redirect: vi.fn((url: string) => { throw new Error(`redirect:${url}`); }),
}));

vi.mock('@/lib/auth/permissions', () => ({
  hasInternalRole: vi.fn(),
  hasPermission: vi.fn(),
  loadAuthContext: mocks.loadAuthContext,
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));

import { requireInternalRoles } from '@/lib/auth/rbac';

describe('server page role guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows an internal role explicitly listed for the route', async () => {
    const context = { user: { id: 'internal-user' }, internalRoles: ['finance'], profile: null, memberships: [] };
    mocks.loadAuthContext.mockResolvedValue(context);

    await expect(requireInternalRoles(['finance', 'admin', 'super_admin'])).resolves.toBe(context);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('redirects an internal role that is not allowed for the route', async () => {
    mocks.loadAuthContext.mockResolvedValue({ user: { id: 'support-user' }, internalRoles: ['support'], profile: null, memberships: [] });

    await expect(requireInternalRoles(['admin', 'super_admin'])).rejects.toThrow('redirect:/login?error=forbidden');
    expect(mocks.redirect).toHaveBeenCalledWith('/login?error=forbidden');
  });

  it('redirects unauthenticated users to login', async () => {
    mocks.loadAuthContext.mockResolvedValue(null);

    await expect(requireInternalRoles(['admin'])).rejects.toThrow('redirect:/login');
    expect(mocks.redirect).toHaveBeenCalledWith('/login');
  });
});
