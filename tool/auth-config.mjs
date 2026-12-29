// Cấu hình kết nối Supabase cho hệ thống tài khoản, xác nhận mã Email và lịch sử đăng nhập.
// Điền Project URL và Publishable / Anon Key từ Supabase Dashboard -> Project Settings -> API.
// Xem hướng dẫn chi tiết trong tệp supabase/SETUP.md.
export const authConfig = {
  supabaseUrl: 'https://sypwyryqsremksphpxlu.supabase.co',
  supabaseAnonKey: 'sb_publishable_t7UnS362er_aJL7gQkuTPw_rYmNPG7W',
  // Mặc định bắt buộc đăng nhập + xác nhận mã Email trên bản web online (https://nguyendaj36.id.vn).
  // Đặt true nếu bạn cũng muốn bật cổng khóa khi chạy localhost (127.0.0.1:4318).
  requireAuthOnLocalhost: false,
  // Các đường dẫn công cụ yêu cầu đăng nhập + xác nhận mã Email (công cụ TOEIC).
  // /blockchain/ mở công khai không cần đăng nhập (vẫn tuân theo trạng thái Bật/Tạm ngưng/Ẩn/Tắt trong Admin).
  protectedPaths: ['/c/tDPZmkPxYt3y/', '/c/PfiCdzKgbXp_/', '/tool/'],
};
