import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const protectedPrefixes = ['/organizer', '/admin', '/api/admin'];
const authPrefixes = ['/login', '/organizer-register', '/forgot-password', '/reset-password'];
const unauthenticatedAuthCodes = new Set(['invalid_token', 'session_not_found', 'refresh_token_not_found']);

function isUnauthenticatedAuthError(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const authError = error as { name?: unknown; status?: unknown; code?: unknown };
  return authError.name === 'AuthSessionMissingError'
    || authError.status === 401
    || (typeof authError.code === 'string' && unauthenticatedAuthCodes.has(authError.code));
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const pathname = request.nextUrl.pathname;
  const isInviteAcceptancePage = pathname === '/organizer-invite/accept' || pathname === '/organizer/staff-invite/accept';
  if (isInviteAcceptancePage) {
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('Cache-Control', 'no-store');
  }
  if (pathname === '/organizer/verification') {
    return NextResponse.redirect(new URL('/organizer/organization', request.url));
  }
  const isProtected = protectedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const isAuthPage = authPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

  // Public pages do not need an Auth network request. Keep event browsing and
  // other public routes available even if the Supabase Auth service is down.
  if (!isProtected && !isAuthPage) return response;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
      cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        if (isInviteAcceptancePage) {
          response.headers.set('Referrer-Policy', 'no-referrer');
          response.headers.set('Cache-Control', 'no-store');
        }
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  let user = null;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error && !isUnauthenticatedAuthError(error)) {
      if (isProtected) return new NextResponse('Authentication is temporarily unavailable. Please try again shortly.', { status: 503 });
      return response;
    }
    user = data.user;
  } catch (error) {
    if (isUnauthenticatedAuthError(error)) {
      user = null;
    } else {
      if (isProtected) return new NextResponse('Authentication is temporarily unavailable. Please try again shortly.', { status: 503 });
      return response;
    }
  }

  if (isProtected && !user) {
    if (pathname === '/api/admin' || pathname.startsWith('/api/admin/')) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }
  if (isProtected && user?.app_metadata?.password_enabled === false && pathname !== '/organizer/staff-invite/accept') {
    return NextResponse.redirect(new URL('/organizer/staff-invite/accept', request.url));
  }
  const isAdminArea = pathname === '/admin' || pathname.startsWith('/admin/') || pathname === '/api/admin' || pathname.startsWith('/api/admin/');
  if (isAdminArea && user) {
    const { data: assignments, error } = await supabase
      .from('racedeck_internal_user_roles')
      .select('role')
      .eq('user_id', user.id)
      .eq('is_active', true);
    if (error) return new NextResponse('Admin access is temporarily unavailable. Please try again shortly.', { status: 503 });
    const roles = new Set((assignments ?? []).map((item) => item.role));
    const isAdmin = roles.has('admin') || roles.has('super_admin');
    const isSuperAdmin = roles.has('super_admin');
    const isFinancePath = pathname.startsWith('/admin/finance/') || pathname === '/admin/finance'
      || pathname.startsWith('/api/admin/refunds') || pathname.startsWith('/api/admin/payment-webhooks');
    const isSupportPath = pathname.startsWith('/admin/support') || pathname.startsWith('/api/admin/support');
    const isAuditPath = pathname.startsWith('/admin/audit-logs');
    const isRolesPath = pathname.startsWith('/admin/roles-permissions') || pathname.startsWith('/api/admin/roles-permissions');
    const allowed = isAdmin
      || (isFinancePath && roles.has('finance'))
      || (isSupportPath && roles.has('support'))
      || (isAuditPath && roles.has('finance'))
      || (isRolesPath && (roles.has('admin') || isSuperAdmin));
    if (!allowed) {
      const apiRequest = pathname.startsWith('/api/');
      if (apiRequest) return NextResponse.json({ error: 'You do not have permission to use this admin feature.' }, { status: 403 });
      const safeLanding = isAdmin
        ? '/admin/dashboard'
        : roles.has('finance')
          ? '/admin/finance/transactions'
          : roles.has('support')
            ? '/admin/support'
            : '/login?error=forbidden';
      return NextResponse.redirect(new URL(safeLanding, request.url));
    }
  }
  const isRegistrationPage = pathname === '/organizer-register';
  const isLoginPage = pathname === '/login';
  if (isAuthPage && user && !isRegistrationPage && !isLoginPage) {
    const requestedNext = request.nextUrl.searchParams.get('next');
    const safeNext = requestedNext?.startsWith('/') && !requestedNext.startsWith('//') ? requestedNext : null;
    return NextResponse.redirect(new URL(safeNext ?? '/organizer/dashboard', request.url));
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2)$).*)'],
};
