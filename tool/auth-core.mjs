import { authConfig } from './auth-config.mjs?v=6fed8a8401';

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

export const DEFAULT_TOOLS = [
  {
    id: 'toeic',
    name: 'Trình luyện đề TOEIC',
    description: 'Lấy đề, lưu đề kèm hình ảnh/âm thanh/đáp án và luyện đề TOEIC.',
    category: 'Học tiếng Anh',
    parent_id: null,
    route_path: '/c/tDPZmkPxYt3y/',
    status: 'enabled',
    disabled_message: 'Trình luyện đề TOEIC hiện đang tạm ngưng để bảo trì. Vui lòng quay lại sau.',
    sort_order: 10,
  },
  {
    id: 'toeic_batch',
    name: 'Lấy hàng loạt đề TOEIC',
    description: 'Tự động quét và tải nhiều đề TOEIC liên tiếp về thư mục máy tính.',
    category: 'Học tiếng Anh',
    parent_id: 'toeic',
    route_path: '/c/tDPZmkPxYt3y/#hang-loat',
    status: 'enabled',
    disabled_message: 'Tính năng Lấy hàng loạt hiện đang tạm ngưng.',
    sort_order: 11,
  },
  {
    id: 'toeic_practice',
    name: 'Luyện đề TOEIC',
    description: 'Ôn tập từng Part hoặc thi thử cả đề TOEIC đã lưu.',
    category: 'Học tiếng Anh',
    parent_id: 'toeic',
    route_path: '/c/PfiCdzKgbXp_/',
    status: 'enabled',
    disabled_message: 'Tính năng Luyện đề hiện đang tạm ngưng.',
    sort_order: 12,
  },
  {
    id: 'blockchain',
    name: 'Bộ sưu tập ArtNFT',
    description: 'Khám phá và phát hành tác phẩm nghệ thuật số dạng NFT trên Ethereum Sepolia.',
    category: 'Blockchain',
    parent_id: null,
    route_path: '/blockchain/',
    status: 'enabled',
    disabled_message: 'Bộ sưu tập ArtNFT hiện đang tạm ngưng hoạt động.',
    sort_order: 20,
  },
];

export const TOOL_SETTINGS_CHANGE_KEY = 'nguyendaj36-tool-settings-changed';

export function indexToolsById(tools = DEFAULT_TOOLS) {
  const map = {};
  for (const item of DEFAULT_TOOLS) map[item.id] = { ...item };
  for (const item of tools ?? []) {
    if (item?.id) map[item.id] = { ...(map[item.id] ?? {}), ...item };
  }
  return map;
}

export function resolveToolAccess({ toolId, tools = DEFAULT_TOOLS, isAdmin = false } = {}) {
  const map = Array.isArray(tools) ? indexToolsById(tools) : (tools || indexToolsById(DEFAULT_TOOLS));
  const tool = toolId ? map[toolId] ?? null : null;
  if (!tool) {
    return { status: 'enabled', allowed: true, visibleInCatalog: true, bypassedByAdmin: false, message: '', tool: null };
  }
  const parent = tool.parent_id ? map[tool.parent_id] ?? null : null;
  const isDisabled = parent?.status === 'disabled' || tool.status === 'disabled';
  const isSuspended = parent?.status === 'suspended' || tool.status === 'suspended';
  const isHidden = parent?.status === 'hidden' || tool.status === 'hidden';

  let status = 'enabled';
  let message = '';
  let visibleInCatalog = true;
  let allowed = true;

  // Priority: disabled (hidden + blocked) > suspended (visible unless hidden + blocked with notice) > hidden (unlisted, direct link works) > enabled
  if (isDisabled) {
    status = 'disabled';
    message = (parent?.status === 'disabled' ? parent.disabled_message : tool.disabled_message)
      || 'Công cụ này hiện đang tắt.';
    // Turning batch collection off also removes it from an admin's normal TOEIC page.
    allowed = isAdmin && !(tool.id === 'toeic_batch' && tool.status === 'disabled');
    visibleInCatalog = allowed;
  } else if (isSuspended) {
    status = 'suspended';
    message = (parent?.status === 'suspended' ? parent.disabled_message : tool.disabled_message)
      || 'Công cụ này hiện đang tạm ngưng hoạt động.';
    allowed = isAdmin;
    visibleInCatalog = isAdmin || !isHidden;
  } else if (isHidden) {
    status = 'hidden';
    message = '';
    allowed = true;
    visibleInCatalog = isAdmin;
  }

  return {
    status,
    allowed,
    visibleInCatalog,
    bypassedByAdmin: Boolean(allowed && (status === 'disabled' || status === 'suspended')),
    message,
    tool,
  };
}

const VERIFIED_AT_KEY = 'nguyendaj36-email-otp-verified-at';
const TAB_VERIFIED_KEY = 'nguyendaj36-email-otp-tab-verified';
const LOCAL_PREFS_KEY = 'nguyendaj36-user-preferences';

export const EVENT_LABELS = {
  signup: 'Đăng ký tài khoản',
  signup_verified: 'Xác nhận mã tạo tài khoản',
  password_login: 'Đăng nhập bằng mật khẩu',
  email_otp_sent: 'Gửi mã xác nhận qua email',
  email_otp_verified: 'Xác nhận mã email thành công',
  email_otp_failed: 'Nhập sai mã xác nhận email',
  '2fa_verified': 'Xác thực đăng nhập thành công',
  '2fa_failed': 'Nhập sai mã xác thực',
  password_reset_requested: 'Yêu cầu khôi phục mật khẩu',
  password_changed: 'Đổi mật khẩu (xác nhận qua email)',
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
  if (dir === '/admin/' || dir.startsWith('/admin/')) return 'admin';
  if (dir === '/blockchain/' || dir.startsWith('/blockchain/')) return 'blockchain';
  if (isProtectedPath(dir, config)) return 'toeic';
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

export function normalizeEmailOtpCode(raw) {
  const digits = typeof raw === 'string' ? raw.replace(/[\s-]+/g, '').trim() : '';
  return /^\d{6,8}$/.test(digits) ? digits : null;
}

export function parseJwtPayload(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = typeof atob === 'function'
      ? decodeURIComponent(Array.from(atob(padded), (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''))
      : Buffer.from(padded, 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function hasEmailOtpAmr(accessToken) {
  const payload = parseJwtPayload(accessToken);
  const amr = Array.isArray(payload?.amr) ? payload.amr : [];
  return amr.some((item) => item && (item.method === 'otp' || item.method === 'email/signup'));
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

export function mapAuthError(error, lang = getLocalPreferences().language) {
  const raw = typeof error === 'string' ? error : (error?.message || error?.error_description || '');
  const lower = raw.toLowerCase();
  const isEn = lang === 'en';
  if (!raw) return isEn ? 'Authentication error. Please try again.' : 'Đã xảy ra lỗi xác thực. Hãy thử lại.';
  if (lower.includes('invalid login credentials')) {
    return isEn ? 'Incorrect email or password.' : 'Email hoặc mật khẩu không đúng.';
  }
  if (lower.includes('email not confirmed')) {
    return isEn ? 'Email not confirmed yet. Please check your inbox and confirm first.' : 'Email chưa được xác minh. Hãy mở hộp thư bấm liên kết xác nhận rồi đăng nhập lại.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return isEn ? 'This email is already registered. Please sign in instead.' : 'Email này đã được đăng ký tài khoản. Hãy chuyển sang đăng nhập.';
  }
  if (lower.includes('error sending confirmation email') || lower.includes('error sending magic link') || lower.includes('error sending recovery email') || lower.includes('error sending reauthentication') || lower.includes('error sending email') || lower.includes('error sending invite')) {
    return isEn
      ? 'Could not send email from the server. Please ask the administrator to check SMTP settings (App Password without spaces, Port 587/465).'
      : 'Không gửi được email từ máy chủ. Hãy kiểm tra lại cấu hình Custom SMTP trên Supabase (mật khẩu ứng dụng viết liền bỏ dấu cách, cổng 587 hoặc 465).';
  }
  if (lower.includes('email address not authorized')) {
    return isEn
      ? 'This email address is not authorized by the default mail server. Enable Custom SMTP in Supabase.'
      : 'Máy chủ email mặc định không cho phép gửi tới địa chỉ này. Hãy bật Custom SMTP trên Supabase.';
  }
  if (lower.includes('reauthentication') || lower.includes('nonce') || lower.includes('otp_expired') || lower.includes('token has expired') || lower.includes('invalid token') || lower.includes('token is invalid')) {
    return isEn
      ? 'The email verification code is incorrect or has expired. Please request a new code.'
      : 'Mã xác nhận từ email không đúng hoặc đã hết hạn. Hãy bấm gửi lại mã xác nhận email.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('for security purposes, you can only request this after')) {
    return isEn
      ? 'Your request is being processed. Please wait a moment and try again!!'
      : 'Yêu cầu của bạn đang được xử lý. Hãy chờ một lát rồi thử lại hoặc next!!';
  }
  if (lower.includes('same password') || lower.includes('different from the old password')) {
    return isEn ? 'New password must be different from your current password.' : 'Mật khẩu mới cần khác mật khẩu hiện tại.';
  }
  if (lower.includes('weak password') || lower.includes('password should be at least')) {
    return isEn ? 'Password is too weak. Use at least 8 characters with uppercase, lowercase, and a number.' : 'Mật khẩu chưa đủ mạnh. Hãy dùng ít nhất 8 ký tự gồm chữ hoa, chữ thường và số.';
  }
  if (lower.includes('invalid email') || lower.includes('unable to validate email') || lower.includes('email address') && lower.includes('invalid')) {
    return isEn ? 'Invalid email address.' : 'Địa chỉ email không hợp lệ.';
  }
  if (lower.includes('signups not allowed') || lower.includes('database error saving new user') || lower.includes('khóa chức năng tạo tài khoản') || lower.includes('chức năng này đang được bảo trì')) {
    return isEn ? 'This feature is currently under maintenance!!!' : 'Chức năng này đang được bảo trì!!!';
  }
  if (lower.includes('user not found')) {
    return isEn ? 'Account not found for this email.' : 'Không tìm thấy tài khoản tương ứng với email này.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return isEn ? 'Could not reach the Supabase authentication server. Please check your connection.' : 'Không kết nối được tới máy chủ xác thực Supabase. Hãy kiểm tra mạng và cấu hình dự án.';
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
  toolAccess = null,
  emailOtpVerified = false,
  prefs = DEFAULT_PREFERENCES,
  lastVerifiedAt = 0,
  tabVerified = false,
  now = Date.now(),
}) {
  if (toolAccess && !toolAccess.allowed && (toolAccess.status === 'disabled' || toolAccess.status === 'suspended')) {
    return {
      status: toolAccess.status === 'suspended' ? 'tool_suspended' : 'tool_disabled',
      reason: toolAccess.message
        || (toolAccess.status === 'suspended' ? 'Công cụ này hiện đang tạm ngưng hoạt động.' : 'Công cụ này hiện đang tắt.'),
    };
  }
  if (isLocalhost && !requireAuthOnLocalhost && !requireAdmin) {
    return { status: 'bypass', reason: 'localhost' };
  }
  if (!configured) {
    return { status: 'unconfigured', reason: 'missing_supabase_config' };
  }
  const isAdmin = profile?.role === 'admin';
  if (!session?.user) {
    return { status: 'unauthenticated', reason: 'no_session' };
  }
  if (session.user.email && !session.user.email_confirmed_at && !session.user.confirmed_at) {
    return { status: 'needs_email_verification', reason: 'unconfirmed_email' };
  }
  if (profile?.is_banned) {
    return { status: 'banned', reason: profile.ban_reason || '' };
  }
  if (appSettings?.maintenance_mode && !isAdmin) {
    return { status: 'maintenance', reason: appSettings.maintenance_message || DEFAULT_APP_SETTINGS.maintenance_message };
  }
  if (appSettings?.require_approval && profile?.is_approved === false && !isAdmin) {
    return { status: 'pending_approval', reason: 'awaiting_admin' };
  }
  if (!emailOtpVerified) {
    return { status: 'needs_email_otp', reason: 'awaiting_email_code' };
  }
  const requireEachTab = Boolean(prefs.require2faEachTab || appSettings?.default_require_2fa_each_tab);
  if (requireEachTab && !tabVerified) {
    return { status: 'needs_email_otp', reason: 'new_tab' };
  }
  if (prefs.idleLockMinutes > 0 && (!lastVerifiedAt || now - lastVerifiedAt > prefs.idleLockMinutes * 60_000)) {
    return { status: 'needs_email_otp', reason: 'idle_timeout' };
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
      clientPromise = import('./vendor/supabase.mjs?v=6fed8a8401').then(({ createClient }) => {
        const client = createClient(config.supabaseUrl.trim(), config.supabaseAnonKey.trim(), {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
        client.auth.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT') clearVerifiedMarks();
          if (event === 'SIGNED_IN' && session?.access_token && hasEmailOtpAmr(session.access_token)) {
            markVerifiedNow();
          }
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

  async function fetchAppTools(client) {
    let tools = [];
    try {
      const { data, error } = await client
        .from('app_tools')
        .select('id, name, description, category, parent_id, route_path, status, disabled_message, sort_order, updated_at')
        .order('sort_order', { ascending: true });
      if (!error && Array.isArray(data)) tools = data;
    } catch {
      // Table may not exist yet before admin-schema.sql is applied.
    }
    if (tools.some((t) => t.id === 'toeic') && tools.some((t) => t.id === 'toeic_batch')) return tools;
    const indexed = indexToolsById(tools);
    indexed.toeic_batch = { ...indexed.toeic_batch, status: 'disabled',
      disabled_message: 'Chưa đọc được trạng thái Lấy hàng loạt. Vui lòng thử lại sau.' };
    return Object.values(indexed);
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

  async function getState({ requireAdmin = false, toolId = null } = {}) {
    const configured = isAuthConfigured(config);
    const client = await getClient();
    if (!client) {
      const tools = DEFAULT_TOOLS.map((t) => ({ ...t }));
      const toolsById = indexToolsById(tools);
      const toolAccess = toolId ? resolveToolAccess({ toolId, tools: toolsById, isAdmin: false }) : null;
      return {
        configured,
        isLocalhost,
        session: null,
        user: null,
        profile: null,
        appSettings: { ...DEFAULT_APP_SETTINGS },
        tools,
        toolsById,
        toolAccess,
        emailOtpVerified: false,
        prefs: getLocalPreferences(),
        access: evaluateAccessState({
          configured,
          isLocalhost,
          requireAuthOnLocalhost: config.requireAuthOnLocalhost,
          requireAdmin,
          toolAccess,
        }),
      };
    }

    const [{ data: { session } }, appSettings, tools] = await Promise.all([
      client.auth.getSession(),
      fetchAppSettings(client),
      fetchAppTools(client),
    ]);
    const toolsById = indexToolsById(tools);
    if (!session?.user) {
      const toolAccess = toolId ? resolveToolAccess({ toolId, tools: toolsById, isAdmin: false }) : null;
      return {
        configured,
        isLocalhost,
        session: null,
        user: null,
        profile: null,
        appSettings,
        tools,
        toolsById,
        toolAccess,
        emailOtpVerified: false,
        prefs: getLocalPreferences(),
        access: evaluateAccessState({
          configured,
          isLocalhost,
          requireAuthOnLocalhost: config.requireAuthOnLocalhost,
          requireAdmin,
          appSettings,
          toolAccess,
        }),
      };
    }

    const profile = await fetchOrCreateProfile(client, session.user);
    const emailOtpVerified = hasEmailOtpAmr(session.access_token);
    if (emailOtpVerified && !readVerifiedAt()) {
      try { localStorage.setItem(VERIFIED_AT_KEY, String(Date.now())); } catch {}
    }

    const prefs = profile?.preferences ?? getLocalPreferences();
    const isAdmin = profile?.role === 'admin';
    const toolAccess = toolId ? resolveToolAccess({ toolId, tools: toolsById, isAdmin }) : null;
    const access = evaluateAccessState({
      configured,
      isLocalhost,
      requireAuthOnLocalhost: config.requireAuthOnLocalhost,
      requireAdmin,
      session,
      profile,
      appSettings,
      toolAccess,
      emailOtpVerified,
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
      tools,
      toolsById,
      toolAccess,
      emailOtpVerified,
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

  async function sendEmailOtpInternal(client, cleanEmail) {
    const redirectTo = typeof location !== 'undefined'
      ? `${location.origin}${location.pathname}`
      : undefined;
    const { error } = await client.auth.signInWithOtp({
      email: cleanEmail,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: redirectTo,
      },
    });
    if (error) throw new Error(mapAuthError(error));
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
    async getTools() {
      const client = await getClient();
      return client ? fetchAppTools(client) : DEFAULT_TOOLS;
    },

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
      const lang = getLocalPreferences().language === 'en' ? 'en' : 'vi';
      const redirectTo = `${location.origin}/cong-cu/`;
      const { data, error } = await client.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: { display_name: cleanName || cleanEmail.split('@')[0], lang },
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

    async verifySignupEmailOtp({ email, code }) {
      const client = await requireClient();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanCode = normalizeEmailOtpCode(code);
      if (!cleanEmail) throw new Error('Không xác định được email cần xác nhận.');
      if (!cleanCode) {
        const isEn = getLocalPreferences().language === 'en';
        throw new Error(isEn ? 'Verification code must be 6 to 8 digits.' : 'Mã xác nhận từ email phải gồm 6 đến 8 chữ số.');
      }
      const { error } = await client.auth.verifyOtp({
        email: cleanEmail,
        token: cleanCode,
        type: 'signup',
      });
      if (error) {
        throw new Error(mapAuthError(error));
      }
      markVerifiedNow();
      await logEvent('signup_verified', 'success', 'Xác nhận mã tạo tài khoản 6 số thành công');
      return getState();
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

    async signIn({ email, password, requireAdmin = false }) {
      const client = await requireClient();
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail || !password) throw new Error('Hãy nhập đầy đủ email và mật khẩu.');
      const { data: signInData, error } = await client.auth.signInWithPassword({ email: cleanEmail, password });
      if (error) throw new Error(mapAuthError(error));
      clearVerifiedMarks();
      const currentLang = getLocalPreferences().language === 'en' ? 'en' : 'vi';
      if (signInData?.user?.user_metadata?.lang !== currentLang) {
        await client.auth.updateUser({ data: { lang: currentLang } }).catch(() => {});
      }
      await logEvent('password_login', 'success', 'Đã vượt bước mật khẩu, đang gửi mã xác nhận qua email');

      let otpSent = false;
      let otpWarning = '';
      try {
        await sendEmailOtpInternal(client, cleanEmail);
        otpSent = true;
        await logEvent('email_otp_sent', 'success', `Đã gửi mã xác nhận về ${cleanEmail}`);
      } catch (otpError) {
        otpWarning = otpError.message;
      }

      return {
        state: await getState({ requireAdmin }),
        otpSent,
        otpWarning,
      };
    },

    async sendLoginEmailOtp(email) {
      const client = await requireClient();
      const { data: { session } } = await client.auth.getSession();
      const cleanEmail = String(email || session?.user?.email || '').trim().toLowerCase();
      if (!cleanEmail) throw new Error('Không xác định được email tài khoản.');
      await sendEmailOtpInternal(client, cleanEmail);
      await logEvent('email_otp_sent', 'success', `Gửi lại mã xác nhận về ${cleanEmail}`);
    },

    async verifyLoginEmailOtp({ email, code, requireAdmin = false }) {
      const client = await requireClient();
      const { data: { session } } = await client.auth.getSession();
      const cleanEmail = String(email || session?.user?.email || '').trim().toLowerCase();
      const cleanCode = normalizeEmailOtpCode(code);
      if (!cleanEmail) throw new Error('Không xác định được email tài khoản.');
      if (!cleanCode) throw new Error('Mã xác nhận từ email phải gồm 6 đến 8 chữ số.');
      const { error } = await client.auth.verifyOtp({
        email: cleanEmail,
        token: cleanCode,
        type: 'email',
      });
      if (error) {
        await logEvent('email_otp_failed', 'failure', 'Nhập sai hoặc hết hạn mã xác nhận email');
        throw new Error(mapAuthError(error));
      }
      markVerifiedNow();
      await logEvent('email_otp_verified', 'success', 'Xác nhận mã email thành công');
      return getState({ requireAdmin });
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

    async completePasswordRecovery({ newPassword }) {
      const client = await requireClient();
      const strength = validatePasswordStrength(newPassword);
      if (!strength.ok) throw new Error(`Mật khẩu mới cần ${strength.issues.join(', ')}.`);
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

    async changePasswordWithEmail({ emailCode, newPassword }) {
      const client = await requireClient();
      const nonce = String(emailCode || '').replace(/\s+/g, '').trim();
      if (!nonce) throw new Error('Hãy nhập mã xác nhận đã gửi về email của bạn.');
      const strength = validatePasswordStrength(newPassword);
      if (!strength.ok) throw new Error(`Mật khẩu mới cần ${strength.issues.join(', ')}.`);
      const { error } = await client.auth.updateUser({ password: newPassword, nonce });
      if (error) throw new Error(mapAuthError(error));
      await logEvent('password_changed', 'success', 'Đổi mật khẩu (đã xác nhận email)');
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
          if (partial && 'language' in partial) {
            await client.auth.updateUser({ data: { lang: merged.language } }).catch(() => {});
          }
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

    async adminListTools() {
      const client = await requireClient();
      const { data, error } = await client.rpc('admin_list_tools');
      if (error) throw new Error(mapAuthError(error));
      return data ?? [];
    },

    async adminUpdateTool({ id, status = null, disabledMessage = null }) {
      const client = await requireClient();
      const { data, error } = await client.rpc('admin_update_tool', {
        p_id: id,
        p_status: status,
        p_disabled_message: disabledMessage,
      });
      if (error) throw new Error(mapAuthError(error));
      try { localStorage.setItem(TOOL_SETTINGS_CHANGE_KEY, crypto.randomUUID()); } catch {}
      return data;
    },
  };

  cachedService = service;
  return service;
}
