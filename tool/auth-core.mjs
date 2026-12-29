import { authConfig } from './auth-config.mjs';

export const DEFAULT_PREFERENCES = {
  language: 'vi',
  theme: 'light',
  fontSize: 'normal',
  accent: 'default',
  idleLockMinutes: 0,
  require2faEachTab: false,
  defaultWaitSeconds: 5,
  reuseCompletedSessions: true,
  playCompletionChime: true,
  desktopNotifications: true,
};

export const DEFAULT_APP_SETTINGS = {
  allow_signup: true,
  require_approval: false,
  maintenance_mode: false,
  maintenance_message: 'Hệ thống đang bảo trì định kỳ. Vui lòng quay lại sau ít phút.',
  default_require_2fa_each_tab: false,
  announcement: '',
};

const VERIFIED_AT_KEY = 'nguyendaj36-2fa-verified-at';
const TAB_VERIFIED_KEY = 'nguyendaj36-2fa-tab-verified';
const LOCAL_PREFS_KEY = 'nguyendaj36-user-preferences';

export const EVENT_LABELS = {
  signup: 'Đăng ký tài khoản',
  password_login: 'Đăng nhập bằng mật khẩu',
  '2fa_enrolled': 'Bật Google Authenticator (2FA)',
  '2fa_verified': 'Xác thực mã 2FA thành công',
  '2fa_failed': 'Nhập sai mã 2FA',
  '2fa_rotated': 'Đổi thiết bị Google Authenticator',
  password_reset_requested: 'Yêu cầu khôi phục mật khẩu',
  password_changed: 'Đổi mật khẩu (xác nhận email + 2FA)',
  signout_others: 'Đăng xuất các thiết bị khác',
  logout: 'Đăng xuất',
};

export function isAuthConfigured(config = authConfig) {
  const url = typeof config?.supabaseUrl === 'string' ? config.supabaseUrl.trim() : '';
  const key = typeof config?.supabaseAnonKey === 'string' ? config.supabaseAnonKey.trim() : '';
  return /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(url) && key.length >= 20;
}

export function normalizeDirectoryPath(pathname) {
  if (typeof pathname !== 'string' || !pathname) return '/';
  const cleaned = pathname.replace(/\/(?:index\.html)?$/i, '') + '/';
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

export function isProtectedPath(pathname, config = authConfig) {
  const dir = normalizeDirectoryPath(pathname);
  const protectedList = (config?.protectedPaths ?? []).map(normalizeDirectoryPath);
  return protectedList.includes(dir);
}

export function detectActiveTool(pathname, config = authConfig) {
  const dir = normalizeDirectoryPath(pathname);
  if (isProtectedPath(dir, config)) return 'toeic';
  if (dir === '/admin/' || dir.startsWith('/admin/')) return 'admin';
  if (dir === '/blockchain/' || dir.startsWith('/blockchain/')) return 'blockchain';
  return null;
}

export function shouldShowToolPreferencesTab({ pathname, user, accessStatus }, config = authConfig) {
  const tool = detectActiveTool(pathname, config);
  if (tool !== 'toeic') return false;
  return Boolean(user) || accessStatus === 'bypass';
}

export function canShowSignupOption({ requireAdmin = false } = {}) {
  return !requireAdmin;
}

export function isSignupBlocked({ appSettings = DEFAULT_APP_SETTINGS } = {}) {
  return appSettings?.allow_signup === false;
}

export function normalizeTotpCode(raw) {
  const digits = typeof raw === 'string' ? raw.replace(/[\s-]+/g, '').trim() : '';
  return /^\d{6}$/.test(digits) ? digits : null;
}

export function validatePasswordStrength(password) {
  const value = typeof password === 'string' ? password : '';
  const issues = [];
  if (value.length < 8) issues.push('ít nhất 8 ký tự');
  if (!/[a-z]/.test(value)) issues.push('ít nhất 1 chữ thường');
  if (!/[A-Z]/.test(value)) issues.push('ít nhất 1 chữ hoa');
  if (!/\d/.test(value)) issues.push('ít nhất 1 chữ số');
  const hasSymbol = /[^A-Za-z0-9]/.test(value);
  const score = Math.max(0, 4 - issues.length) + (value.length >= 12 && hasSymbol ? 1 : 0);
  const label = score >= 5 ? 'Rất mạnh' : score >= 4 ? 'Mạnh' : score >= 2 ? 'Trung bình' : 'Yếu';
  return { ok: issues.length === 0, score, label, issues };
}

export function describeDevice(ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  const s = String(ua || '');
  const os = /Windows/i.test(s) ? 'Windows'
    : /Android/i.test(s) ? 'Android'
    : /iPhone|iPad|iPod/i.test(s) ? 'iOS'
    : /Mac OS X|Macintosh/i.test(s) ? 'macOS'
    : /Linux/i.test(s) ? 'Linux'
    : 'Thiết bị khác';
  const browser = /Edg\//i.test(s) ? 'Edge'
    : /OPR\//i.test(s) ? 'Opera'
    : /Chrome\//i.test(s) ? 'Chrome'
    : /Firefox\//i.test(s) ? 'Firefox'
    : /Safari\//i.test(s) ? 'Safari'
    : 'Trình duyệt';
  return `${os} · ${browser}`;
}

export function mapAuthError(error) {
  const raw = typeof error === 'string' ? error : (error?.message || error?.error_description || '');
  const lower = raw.toLowerCase();
  if (!raw) return 'Đã xảy ra lỗi xác thực. Hãy thử lại.';
  if (lower.includes('invalid login credentials')) return 'Email hoặc mật khẩu không đúng.';
  if (lower.includes('email not confirmed')) return 'Email chưa được xác minh. Hãy mở hộp thư bấm liên kết xác nhận rồi đăng nhập lại.';
  if (lower.includes('user already registered') || lower.includes('already been registered')) return 'Email này đã được đăng ký tài khoản. Hãy chuyển sang đăng nhập.';
  if (lower.includes('invalid totp') || lower.includes('mfa verification failed') || lower.includes('invalid_credentials') && lower.includes('mfa')) {
    return 'Mã Google Authenticator 6 số không đúng hoặc đã hết hạn. Hãy nhập mã mới nhất trên ứng dụng.';
  }
  if (lower.includes('aal2') || lower.includes('mfa')) return 'Vui lòng xác thực mã 6 số Google Authenticator trước khi thực hiện thao tác này.';
  if (lower.includes('reauthentication') || lower.includes('nonce') || lower.includes('otp_expired') || lower.includes('token has expired')) {
    return 'Mã xác nhận từ email không đúng hoặc đã hết hạn. Hãy bấm gửi lại mã xác nhận email.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('for security purposes, you can only request this after')) {
    return 'Bạn gửi yêu cầu hơi nhanh. Hãy chờ khoảng 60 giây rồi thử lại.';
  }
  if (lower.includes('same password') || lower.includes('different from the old password')) {
    return 'Mật khẩu mới cần khác mật khẩu hiện tại.';
  }
  if (lower.includes('weak password') || lower.includes('password should be at least')) {
    return 'Mật khẩu chưa đủ mạnh. Hãy dùng ít nhất 8 ký tự gồm chữ hoa, chữ thường và số.';
  }
  if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    return 'Địa chỉ email không hợp lệ.';
  }
  if (lower.includes('database error saving new user') || lower.includes('khóa chức năng tạo tài khoản') || lower.includes('chức năng này đang được bảo trì')) {
    return 'Chức năng này đang được bảo trì!!!';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Không kết nối được tới máy chủ xác thực Supabase. Hãy kiểm tra mạng và cấu hình dự án.';
  }
  return raw;
}

export function mergePreferences(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    language: ['vi', 'en'].includes(src.language) ? src.language : 'vi',
    theme: ['light', 'dark', 'system'].includes(src.theme) ? src.theme : 'light',
    fontSize: ['small', 'normal', 'large'].includes(src.fontSize) ? src.fontSize : 'normal',
    accent: ['default', 'forest', 'ocean'].includes(src.accent) ? src.accent : 'default',
    idleLockMinutes: [0, 15, 30, 60].includes(Number(src.idleLockMinutes)) ? Number(src.idleLockMinutes) : 0,
    require2faEachTab: Boolean(src.require2faEachTab),
    defaultWaitSeconds: Math.max(0, Math.min(60, Math.round(Number(src.defaultWaitSeconds ?? 5) || 0))),
    reuseCompletedSessions: src.reuseCompletedSessions !== false,
    playCompletionChime: src.playCompletionChime !== false,
    desktopNotifications: src.desktopNotifications !== false,
  };
}

export function getLocalPreferences() {
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    return mergePreferences(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function mirrorPreferencesToLocal(prefs) {
  const clean = mergePreferences(prefs);
  try {
    localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(clean));
    localStorage.setItem('toeic-batch-wait-seconds', String(clean.defaultWaitSeconds));
    localStorage.setItem('toeic-batch-reuse-completed', String(clean.reuseCompletedSessions));
  } catch {}
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    try { window.dispatchEvent(new CustomEvent('nguyendaj36:prefs-changed', { detail: clean })); } catch {}
  }
  return clean;
}

export function evaluateAccessState({
  configured,
  isLocalhost = false,
  requireAuthOnLocalhost = false,
  requireAdmin = false,
  session = null,
  profile = null,
  appSettings = DEFAULT_APP_SETTINGS,
  aal = null,
  verifiedFactors = [],
  prefs = DEFAULT_PREFERENCES,
  lastVerifiedAt = 0,
  tabVerified = false,
  now = Date.now(),
}) {
  if (isLocalhost && !requireAuthOnLocalhost && !requireAdmin) {
    return { status: 'bypass', reason: 'localhost' };
  }
  if (!configured) {
    return { status: 'unconfigured', reason: 'missing_supabase_config' };
  }
  if (!session?.user) {
    return { status: 'unauthenticated', reason: 'no_session' };
  }
  if (session.user.email && !session.user.email_confirmed_at && !session.user.confirmed_at) {
    return { status: 'needs_email_verification', reason: 'unconfirmed_email' };
  }
  if (profile?.is_banned) {
    return { status: 'banned', reason: profile.ban_reason || '' };
  }
  const isAdmin = profile?.role === 'admin';
  if (appSettings?.maintenance_mode && !isAdmin) {
    return { status: 'maintenance', reason: appSettings.maintenance_message || DEFAULT_APP_SETTINGS.maintenance_message };
  }
  if (appSettings?.require_approval && profile?.is_approved === false && !isAdmin) {
    return { status: 'pending_approval', reason: 'awaiting_admin' };
  }
  if (!Array.isArray(verifiedFactors) || verifiedFactors.length === 0) {
    return { status: 'needs_2fa_enroll', reason: 'no_totp_factor' };
  }
  if (aal !== 'aal2') {
    return { status: 'needs_2fa_verify', reason: 'aal1' };
  }
  const requireEachTab = Boolean(prefs.require2faEachTab || appSettings?.default_require_2fa_each_tab);
  if (requireEachTab && !tabVerified) {
    return { status: 'needs_2fa_verify', reason: 'new_tab' };
  }
  if (prefs.idleLockMinutes > 0 && (!lastVerifiedAt || now - lastVerifiedAt > prefs.idleLockMinutes * 60_000)) {
    return { status: 'needs_2fa_verify', reason: 'idle_timeout' };
  }
  if (requireAdmin && !isAdmin) {
    return { status: 'forbidden', reason: 'not_admin' };
  }
  return { status: 'unlocked', reason: 'verified' };
}

function readVerifiedAt() {
  try { return Number(localStorage.getItem(VERIFIED_AT_KEY)) || 0; } catch { return 0; }
}

function markVerifiedNow() {
  try {
    localStorage.setItem(VERIFIED_AT_KEY, String(Date.now()));
    sessionStorage.setItem(TAB_VERIFIED_KEY, '1');
  } catch {}
}

function clearVerifiedMarks() {
  try {
    localStorage.removeItem(VERIFIED_AT_KEY);
    sessionStorage.removeItem(TAB_VERIFIED_KEY);
  } catch {}
}

function isTabVerified() {
  try { return sessionStorage.getItem(TAB_VERIFIED_KEY) === '1'; } catch { return false; }
}

let cachedService = null;

export function getAuthService(config = authConfig) {
  if (cachedService) return cachedService;
  let clientPromise = null;
  const listeners = new Set();

  const isLocalhost = typeof location !== 'undefined'
    && (location.hostname === '127.0.0.1' || location.hostname === 'localhost');

  async function getClient() {
    if (!isAuthConfigured(config)) return null;
    if (!clientPromise) {
      clientPromise = import('./vendor/supabase.mjs').then(({ createClient }) => {
        const client = createClient(config.supabaseUrl.trim(), config.supabaseAnonKey.trim(), {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
        client.auth.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT') clearVerifiedMarks();
          for (const listener of listeners) {
            try { listener(event, session); } catch {}
          }
        });
        return client;
      });
    }
    return clientPromise;
  }

  async function logEvent(eventType, status = 'success', detail = '') {
    const client = await getClient();
    if (!client) return;
    try {
      const { data: { session } } = await client.auth.getSession();
      if (!session?.user?.id) return;
      await client.from('login_history').insert({
        user_id: session.user.id,
        event_type: eventType,
        status,
        device: describeDevice(),
        path: typeof location !== 'undefined' ? location.pathname : '',
        detail: String(detail || '').slice(0, 300),
      });
    } catch {
      // Never block authentication flows if optional audit logging fails.
    }
  }

  async function fetchAppSettings(client) {
    try {
      const { data, error } = await client
        .from('app_settings')
        .select('allow_signup, require_approval, maintenance_mode, maintenance_message, default_require_2fa_each_tab, announcement, updated_at')
        .eq('id', 1)
        .maybeSingle();
      if (!error && data) return { ...DEFAULT_APP_SETTINGS, ...data };
    } catch {
      // Table may not exist yet before admin-schema.sql is applied.
    }
    return { ...DEFAULT_APP_SETTINGS };
  }

  async function fetchOrCreateProfile(client, user) {
    try {
      let { data, error } = await client
        .from('user_profiles')
        .select('id, email, display_name, preferences, role, is_approved, is_banned, ban_reason, created_at, updated_at')
        .eq('id', user.id)
        .maybeSingle();
      if (error && /column|does not exist/i.test(error.message || '')) {
        ({ data, error } = await client
          .from('user_profiles')
          .select('id, email, display_name, preferences, created_at, updated_at')
          .eq('id', user.id)
          .maybeSingle());
      }
      if (!error && data) {
        const prefs = mirrorPreferencesToLocal(data.preferences);
        return { role: 'user', is_approved: true, is_banned: false, ban_reason: '', ...data, preferences: prefs };
      }
      const fallbackName = user.user_metadata?.display_name || (user.email || '').split('@')[0] || 'Thành viên';
      const initial = { id: user.id, email: user.email || '', display_name: fallbackName, preferences: DEFAULT_PREFERENCES };
      const { data: inserted } = await client.from('user_profiles').upsert(initial).select().maybeSingle();
      const prefs = mirrorPreferencesToLocal(inserted?.preferences ?? DEFAULT_PREFERENCES);
      return { role: 'user', is_approved: true, is_banned: false, ban_reason: '', ...(inserted ?? initial), preferences: prefs };
    } catch {
      return {
        id: user.id,
        email: user.email || '',
        display_name: user.user_metadata?.display_name || (user.email || '').split('@')[0] || 'Thành viên',
        role: 'user',
        is_approved: true,
        is_banned: false,
        ban_reason: '',
        preferences: getLocalPreferences(),
        created_at: user.created_at,
      };
    }
  }

  async function getState({ requireAdmin = false } = {}) {
    const configured = isAuthConfigured(config);
    const client = await getClient();
    if (!client) {
      return {
        configured,
        isLocalhost,
        session: null,
        user: null,
        profile: null,
        appSettings: { ...DEFAULT_APP_SETTINGS },
        aal: null,
        verifiedFactors: [],
        allFactors: [],
        prefs: getLocalPreferences(),
        access: evaluateAccessState({
          configured,
          isLocalhost,
          requireAuthOnLocalhost: config.requireAuthOnLocalhost,
          requireAdmin,
        }),
      };
    }

    const [{ data: { session } }, appSettings] = await Promise.all([
      client.auth.getSession(),
      fetchAppSettings(client),
    ]);
    if (!session?.user) {
      return {
        configured,
        isLocalhost,
        session: null,
        user: null,
        profile: null,
        appSettings,
        aal: null,
        verifiedFactors: [],
        allFactors: [],
        prefs: getLocalPreferences(),
        access: evaluateAccessState({
          configured,
          isLocalhost,
          requireAuthOnLocalhost: config.requireAuthOnLocalhost,
          requireAdmin,
          appSettings,
        }),
      };
    }

    const [{ data: aalData }, { data: factorsData }, profile] = await Promise.all([
      client.auth.mfa.getAuthenticatorAssuranceLevel().catch(() => ({ data: null })),
      client.auth.mfa.listFactors().catch(() => ({ data: null })),
      fetchOrCreateProfile(client, session.user),
    ]);

    const totpFactors = factorsData?.totp ?? [];
    const verifiedFactors = totpFactors.filter((f) => f.status === 'verified');
    const aal = aalData?.currentLevel ?? 'aal1';
    if (aal === 'aal2' && !readVerifiedAt()) {
      try { localStorage.setItem(VERIFIED_AT_KEY, String(Date.now())); } catch {}
    }

    const prefs = profile?.preferences ?? getLocalPreferences();
    const access = evaluateAccessState({
      configured,
      isLocalhost,
      requireAuthOnLocalhost: config.requireAuthOnLocalhost,
      requireAdmin,
      session,
      profile,
      appSettings,
      aal,
      verifiedFactors,
      prefs,
      lastVerifiedAt: readVerifiedAt(),
      tabVerified: isTabVerified(),
    });

    return {
      configured,
      isLocalhost,
      session,
      user: session.user,
      profile,
      appSettings,
      aal,
      verifiedFactors,
      allFactors: totpFactors,
      prefs,
      access,
    };
  }

  async function requireClient() {
    const client = await getClient();
    if (!client) {
      throw new Error('Chưa cấu hình kết nối Supabase trong tệp public/auth-config.mjs (xem supabase/SETUP.md).');
    }
    return client;
  }

  const service = {
    config,
    isConfigured: () => isAuthConfigured(config),
    onAuthChange(fn) {
      listeners.add(fn);
      getClient().catch(() => {});
      return () => listeners.delete(fn);
    },
    getState,

    async signUp({ email, password, displayName }) {
      const client = await requireClient();
      const settings = await fetchAppSettings(client);
      if (settings.allow_signup === false) {
        throw new Error('Chức năng này đang được bảo trì!!!');
      }
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanName = String(displayName || '').trim().slice(0, 80);
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new Error('Hãy nhập địa chỉ email hợp lệ.');
      }
      const strength = validatePasswordStrength(password);
      if (!strength.ok) {
        throw new Error(`Mật khẩu cần ${strength.issues.join(', ')}.`);
      }
      const redirectTo = `${location.origin}/cong-cu/`;
      const { data, error } = await client.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: { display_name: cleanName || cleanEmail.split('@')[0] },
        },
      });
      if (error) throw new Error(mapAuthError(error));
      if (data?.session) {
        await logEvent('signup', 'success', 'Tạo tài khoản mới');
      }
      return {
        needsEmailConfirmation: !data?.session,
        user: data?.user ?? null,
        state: await getState(),
      };
    },

    async resendVerificationEmail(email) {
      const client = await requireClient();
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail) throw new Error('Hãy nhập email cần gửi lại xác minh.');
      const { error } = await client.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: { emailRedirectTo: `${location.origin}/cong-cu/` },
      });
      if (error) throw new Error(mapAuthError(error));
    },

    async signIn({ email, password }) {
      const client = await requireClient();
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail || !password) throw new Error('Hãy nhập đầy đủ email và mật khẩu.');
      const { error } = await client.auth.signInWithPassword({ email: cleanEmail, password });
      if (error) throw new Error(mapAuthError(error));
      clearVerifiedMarks();
      await logEvent('password_login', 'success', 'Đã vượt bước mật khẩu, chờ xác nhận 2FA');
      return getState();
    },

    async startTotpEnroll(friendlyName = 'Google Authenticator') {
      const client = await requireClient();
      const { data: list } = await client.auth.mfa.listFactors();
      const unverified = (list?.all ?? []).filter((f) => f.factor_type === 'totp' && f.status === 'unverified');
      for (const stale of unverified) {
        await client.auth.mfa.unenroll({ factorId: stale.id }).catch(() => {});
      }
      const suffix = (list?.totp ?? []).some((f) => f.status === 'verified' && f.friendly_name === friendlyName)
        ? ` (${new Date().toLocaleDateString('vi-VN')})`
        : '';
      const { data, error } = await client.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `${friendlyName}${suffix}`,
        issuer: 'nguyendaj36.id.vn',
      });
      if (error) throw new Error(mapAuthError(error));
      return {
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
        uri: data.totp.uri,
      };
    },

    async verifyTotp({ factorId, code, isEnroll = false }) {
      const client = await requireClient();
      const clean = normalizeTotpCode(code);
      if (!clean) throw new Error('Mã xác nhận Google Authenticator phải gồm đúng 6 chữ số.');
      const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code: clean });
      if (error) {
        await logEvent('2fa_failed', 'failure', isEnroll ? 'Sai mã khi bật 2FA' : 'Sai mã xác nhận 2FA');
        throw new Error(mapAuthError(error));
      }
      markVerifiedNow();
      await logEvent(isEnroll ? '2fa_enrolled' : '2fa_verified', 'success', isEnroll ? 'Kích hoạt Google Authenticator' : 'Xác nhận danh tính 2FA');
      return getState();
    },

    async rotateTotp({ oldFactorId, currentCode, newFactorId, newCode }) {
      const client = await requireClient();
      const cleanOld = normalizeTotpCode(currentCode);
      const cleanNew = normalizeTotpCode(newCode);
      if (!cleanOld || !cleanNew) throw new Error('Hãy nhập đủ 6 chữ số cho cả mã cũ và mã mới.');
      const checkOld = await client.auth.mfa.challengeAndVerify({ factorId: oldFactorId, code: cleanOld });
      if (checkOld.error) {
        await logEvent('2fa_failed', 'failure', 'Sai mã 2FA cũ khi đổi thiết bị');
        throw new Error(`Mã 2FA cũ không đúng: ${mapAuthError(checkOld.error)}`);
      }
      const checkNew = await client.auth.mfa.challengeAndVerify({ factorId: newFactorId, code: cleanNew });
      if (checkNew.error) {
        throw new Error(`Mã 2FA mới không đúng: ${mapAuthError(checkNew.error)}`);
      }
      const removed = await client.auth.mfa.unenroll({ factorId: oldFactorId });
      if (removed.error) throw new Error(mapAuthError(removed.error));
      markVerifiedNow();
      await logEvent('2fa_rotated', 'success', 'Đã chuyển sang thiết bị Google Authenticator mới');
      return getState();
    },

    async requestPasswordReset(email) {
      const client = await requireClient();
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new Error('Hãy nhập địa chỉ email hợp lệ.');
      }
      const redirectPath = typeof location !== 'undefined' && detectActiveTool(location.pathname, config) === 'admin'
        ? '/admin/?auth=recovery'
        : '/cong-cu/?auth=recovery';
      const redirectTo = `${location.origin}${redirectPath}`;
      const { error } = await client.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
      if (error) throw new Error(mapAuthError(error));
    },

    async completePasswordRecovery({ newPassword, totpCode }) {
      const client = await requireClient();
      const strength = validatePasswordStrength(newPassword);
      if (!strength.ok) throw new Error(`Mật khẩu mới cần ${strength.issues.join(', ')}.`);
      const state = await getState();
      if (state.verifiedFactors.length > 0) {
        const clean = normalizeTotpCode(totpCode);
        if (!clean) throw new Error('Tài khoản đang bật 2FA. Hãy nhập mã 6 số Google Authenticator để đặt lại mật khẩu.');
        const { error: mfaErr } = await client.auth.mfa.challengeAndVerify({
          factorId: state.verifiedFactors[0].id,
          code: clean,
        });
        if (mfaErr) {
          await logEvent('2fa_failed', 'failure', 'Sai mã 2FA khi khôi phục mật khẩu');
          throw new Error(mapAuthError(mfaErr));
        }
        markVerifiedNow();
      }
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) throw new Error(mapAuthError(error));
      await logEvent('password_changed', 'success', 'Khôi phục mật khẩu qua email');
      return getState();
    },

    async requestPasswordChangeEmailCode() {
      const client = await requireClient();
      const { error } = await client.auth.reauthenticate();
      if (error) throw new Error(mapAuthError(error));
    },

    async changePasswordWithEmailAnd2FA({ emailCode, newPassword, totpCode }) {
      const client = await requireClient();
      const nonce = String(emailCode || '').replace(/\s+/g, '').trim();
      if (!nonce) throw new Error('Hãy nhập mã xác nhận đã gửi về email của bạn.');
      const strength = validatePasswordStrength(newPassword);
      if (!strength.ok) throw new Error(`Mật khẩu mới cần ${strength.issues.join(', ')}.`);
      const state = await getState();
      if (state.verifiedFactors.length > 0) {
        const clean = normalizeTotpCode(totpCode);
        if (!clean) throw new Error('Hãy nhập mã 6 số Google Authenticator để xác nhận đổi mật khẩu.');
        const { error: mfaErr } = await client.auth.mfa.challengeAndVerify({
          factorId: state.verifiedFactors[0].id,
          code: clean,
        });
        if (mfaErr) {
          await logEvent('2fa_failed', 'failure', 'Sai mã 2FA khi đổi mật khẩu');
          throw new Error(mapAuthError(mfaErr));
        }
        markVerifiedNow();
      }
      const { error } = await client.auth.updateUser({ password: newPassword, nonce });
      if (error) throw new Error(mapAuthError(error));
      await logEvent('password_changed', 'success', 'Đổi mật khẩu (đã xác nhận email + 2FA)');
      return getState();
    },

    async updateProfile({ displayName }) {
      const client = await requireClient();
      const cleanName = String(displayName || '').trim().slice(0, 80);
      if (!cleanName) throw new Error('Hãy nhập tên hiển thị.');
      const { data: { session } } = await client.auth.getSession();
      if (!session?.user) throw new Error('Bạn chưa đăng nhập.');
      const { error: metaErr } = await client.auth.updateUser({ data: { display_name: cleanName } });
      if (metaErr) throw new Error(mapAuthError(metaErr));
      const { error } = await client
        .from('user_profiles')
        .upsert({ id: session.user.id, email: session.user.email || '', display_name: cleanName });
      if (error) throw new Error(mapAuthError(error));
      return getState();
    },

    async updatePreferences(partial) {
      const current = getLocalPreferences();
      const merged = mirrorPreferencesToLocal({ ...current, ...partial });
      const client = await getClient();
      if (client) {
        const { data: { session } } = await client.auth.getSession();
        if (session?.user) {
          const { error } = await client
            .from('user_profiles')
            .upsert({ id: session.user.id, email: session.user.email || '', preferences: merged });
          if (error) throw new Error(mapAuthError(error));
        }
      }
      return merged;
    },

    async getLoginHistory(limit = 40) {
      const client = await requireClient();
      const { data: { session } } = await client.auth.getSession();
      if (!session?.user) return [];
      const { data, error } = await client
        .from('login_history')
        .select('id, event_type, status, device, path, detail, created_at')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw new Error(mapAuthError(error));
      return data ?? [];
    },

    async signOut({ scope = 'local' } = {}) {
      const client = await requireClient();
      await logEvent(scope === 'others' ? 'signout_others' : 'logout', 'success', scope === 'others' ? 'Thu hồi phiên ở các thiết bị khác' : 'Đăng xuất khỏi thiết bị này');
      if (scope !== 'others') clearVerifiedMarks();
      const { error } = await client.auth.signOut({ scope });
      if (error) throw new Error(mapAuthError(error));
      return getState();
    },

    async adminGetOverview() {
      const client = await requireClient();
      const { data, error } = await client.rpc('admin_get_overview');
      if (error) throw new Error(mapAuthError(error));
      return data;
    },

    async adminListUsers() {
      const client = await requireClient();
      const { data, error } = await client.rpc('admin_list_users');
      if (error) throw new Error(mapAuthError(error));
      return data ?? [];
    },

    async adminUpdateUser({ userId, role = null, isApproved = null, isBanned = null, banReason = null, adminNote = null }) {
      const client = await requireClient();
      const { data, error } = await client.rpc('admin_update_user', {
        p_user_id: userId,
        p_role: role,
        p_is_approved: isApproved,
        p_is_banned: isBanned,
        p_ban_reason: banReason,
        p_admin_note: adminNote,
      });
      if (error) throw new Error(mapAuthError(error));
      return data;
    },

    async adminListLoginHistory({ limit = 100, userId = null, status = null } = {}) {
      const client = await requireClient();
      const { data, error } = await client.rpc('admin_list_login_history', {
        p_limit: limit,
        p_user_id: userId,
        p_status: status,
      });
      if (error) throw new Error(mapAuthError(error));
      return data ?? [];
    },

    async adminListAuditLogs(limit = 80) {
      const client = await requireClient();
      const { data, error } = await client.rpc('admin_list_audit_logs', { p_limit: limit });
      if (error) throw new Error(mapAuthError(error));
      return data ?? [];
    },

    async adminUpdateAppSettings({
      allowSignup,
      requireApproval,
      maintenanceMode,
      maintenanceMessage,
      defaultRequire2faEachTab,
      announcement,
    }) {
      const client = await requireClient();
      const { data, error } = await client.rpc('admin_update_app_settings', {
        p_allow_signup: allowSignup,
        p_require_approval: requireApproval,
        p_maintenance_mode: maintenanceMode,
        p_maintenance_message: maintenanceMessage,
        p_default_require_2fa_each_tab: defaultRequire2faEachTab,
        p_announcement: announcement,
      });
      if (error) throw new Error(mapAuthError(error));
      return data;
    },
  };

  cachedService = service;
  return service;
}
