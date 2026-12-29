// Cấu hình kết nối Supabase cho hệ thống tài khoản, 2FA Google Authenticator và lịch sử đăng nhập.
// Điền Project URL và Publishable / Anon Key từ Supabase Dashboard -> Project Settings -> API.
// Xem hướng dẫn chi tiết trong tệp supabase/SETUP.md.
export const authConfig = {
  supabaseUrl: 'https://sypwyryqsremksphpxlu.supabase.co',
  supabaseAnonKey: 'sb_publishable_t7UnS362er_aJL7gQkuTPw_rYmNPG7W',
  // Mặc định bắt buộc xác thực 2FA trên bản web online (https://nguyendaj36.id.vn).
  // Đặt true nếu bạn cũng muốn bật cổng khóa 2FA khi chạy localhost (127.0.0.1:4318).
  requireAuthOnLocalhost: false,
  // Các đường dẫn công cụ TOEIC được bảo vệ bởi đăng nhập + Google Authenticator 2FA.
  protectedPaths: ['/c/tDPZmkPxYt3y/', '/c/PfiCdzKgbXp_/', '/tool/'],
};
