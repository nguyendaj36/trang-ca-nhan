import { getLocalPreferences } from './auth-core.mjs?v=6fed8a8401';

const STRINGS = {
  vi: {
    // Shared nav & footer
    'nav.skip': 'Đến nội dung',
    'nav.settings': '⚙ Cài đặt',
    'nav.about': 'Giới thiệu',
    'nav.tools': 'Công cụ',
    'nav.toeic': 'Trình luyện đề TOEIC',
    'nav.admin': 'Quản trị',
    'nav.back_tools': '← Công cụ',
    'footer.to_tools': 'Đến trang công cụ',
    'footer.to_about': 'Về trang giới thiệu',
    'footer.back_tools': '← Quay về trang Công cụ',

    // Homepage
    'home.title': 'Trang chủ · nguyendaj36',
    'home.kicker': 'Giới thiệu bản thân',
    'home.hello': 'Xin chào,',
    'home.iam': 'mình là',
    'home.cta': 'Khám phá công cụ',

    // Catalog (/cong-cu/)
    'catalog.title': 'Công cụ · nguyendaj36',
    'catalog.heading_prefix': 'Công cụ ',
    'catalog.heading_em': 'của mình.',
    'catalog.toeic.kicker': 'Học tiếng Anh',
    'catalog.toeic.title': 'Trình luyện đề TOEIC',
    'catalog.toeic.desc': 'Lưu đề cùng hình ảnh, âm thanh và đáp án. Khi ôn lại, bạn có thể chọn từng Part hoặc làm cả đề.',
    'catalog.toeic.collect': 'Lấy và lưu đề',
    'catalog.toeic.practice': 'Luyện đề',
    'catalog.nft.kicker': 'Blockchain · Ethereum Sepolia',
    'catalog.nft.title': 'Bộ sưu tập ArtNFT',
    'catalog.nft.desc': 'Khám phá các tác phẩm nghệ thuật số trên Sepolia. Kết nối ví MetaMask để phát hành tác phẩm của bạn dưới dạng NFT hoặc chuyển NFT cho người khác.',
    'catalog.nft.open': 'Mở ArtNFT',
    'catalog.nft.collection': 'Xem bộ sưu tập',
    'catalog.next': 'Dành cho dự án tiếp theo',

    // TOEIC tool static chrome
    'toeic.tab.collect': 'Lấy và lưu đề',
    'toeic.tab.batch': 'Lấy hàng loạt',
    'toeic.tab.practice': 'Luyện đề',
    'toeic.collect.title': 'Lấy và lưu đề tiếng Anh',
    'toeic.collect.desc': 'Dán link để lấy câu hỏi, đáp án, hình ảnh và âm thanh có trên trang được hỗ trợ.',
    'toeic.collect.url_label': 'Link trang bài tập',
    'toeic.collect.fetch': 'Lấy bài tập',
    'toeic.collect.extension': 'Tải tiện ích Chrome',
    'toeic.collect.web_example': 'Dùng link mẫu',
    'toeic.collect.offline_example': 'Xem mẫu ngoại tuyến',
    'toeic.collect.results': 'Kết quả',
    'toeic.collect.export_csv': 'Tải CSV',
    'toeic.collect.export_json': 'Tải JSON',
    'toeic.collect.status_idle': 'Các câu hỏi trắc nghiệm và điền vào chỗ trống sẽ xuất hiện ở đây.',
    'toeic.collect.exam_name': 'Tên đề khi lưu',
    'toeic.collect.save_exam': 'Chọn nơi lưu và lưu đề',
    'toeic.collect.save_zip': 'Lưu đề ZIP',
    'toeic.collect.enter_path': 'Nhập đường dẫn thư mục',
    'toeic.collect.cancel_picker': 'Hủy chọn thư mục',
    'toeic.collect.parent_folder': 'Đường dẫn thư mục cha',
    'toeic.batch.title': 'Lấy hàng loạt đề TOEIC',
    'toeic.batch.desc': 'Tự động quét toàn bộ đề trên study.thaylongtoeic.com, bỏ qua đề đã có trên máy, tạo lượt thi, chờ nộp bài, mở giải thích chi tiết và lưu từng đề vào thư mục.',
    'toeic.batch.folder': 'Thư mục lưu đề',
    'toeic.batch.choose_folder': 'Chọn thư mục…',
    'toeic.batch.student_code': 'Mã học viên (cho đề "Cho học viên")',
    'toeic.batch.wait_seconds': 'Chờ trước khi nộp (giây)',
    'toeic.batch.reuse_completed': 'Tận dụng lượt thi đã hoàn thành trước đó (nếu có) để bỏ qua bước tạo lượt thi mới',
    'toeic.batch.scan': 'Quét danh sách đề',
    'toeic.batch.recheck': 'Kiểm tra lại thư mục',
    'toeic.batch.list_title': 'Danh sách đề',
    'toeic.batch.start': 'Bắt đầu tải',
    'toeic.batch.stop': 'Dừng',
    'toeic.batch.retry_failed': 'Thử lại đề lỗi',
    'toeic.batch.summary_idle': 'Bấm "Quét danh sách đề" để lấy toàn bộ đề từ study.thaylongtoeic.com.',
    'toeic.batch.issues_title': 'Cần chú ý',
    'toeic.batch.clear_issues': 'Xóa nhật ký lỗi cũ',
    'toeic.batch.only_missing': 'Chỉ hiện đề chưa tải / thiếu file / lỗi',
    'toeic.batch.select_missing': 'Chọn đề chưa tải & thiếu file',
    'toeic.batch.select_visible': 'Chọn mục đang lọc',
    'toeic.batch.clear_selection': 'Bỏ chọn tất cả',
    'toeic.batch.done_title': 'Đã hoàn thành tải đề TOEIC',
    'toeic.batch.close': 'Đóng',
    'toeic.practice.title': 'Luyện đề',
    'toeic.practice.desc': 'Chọn đề đã lưu để ôn từng Part hoặc thi thử cả đề.',
    'toeic.practice.setup': 'Thiết lập bài làm',
    'toeic.practice.open_exam': 'Chọn thư mục chứa đề',
    'toeic.practice.open_json': 'Mở tệp JSON',
    'toeic.practice.library_idle': 'Chọn thư mục chứa các đề đã lưu để xem danh sách.',
    'toeic.practice.saved_exam': 'Đề đã lưu',
    'toeic.practice.mode': 'Chế độ làm bài',
    'toeic.practice.study': 'Ôn tập',
    'toeic.practice.study_desc': 'Chọn Part, nghe từng câu hoặc đoạn hội thoại bao nhiêu lần tùy ý.',
    'toeic.practice.mock': 'Thi thử',
    'toeic.practice.mock_desc': 'Làm cả đề. Câu hoặc nhóm câu được đảo trong từng Part. Phần nghe tự phát một lượt, sau đó chuyển sang Reading.',
    'toeic.practice.pick_parts': 'Chọn Part muốn làm',
    'toeic.practice.all_parts': 'Chọn tất cả',
    'toeic.practice.minutes': 'Thời gian ôn tập (phút)',
    'toeic.practice.shuffle': 'Trộn thứ tự câu hoặc nhóm câu trong từng Part',
    'toeic.practice.start': 'Bắt đầu ôn tập',
    'toeic.practice.finish': 'Nộp bài',
    'toeic.practice.retry': 'Thiết lập lượt mới',
    'toeic.practice.prev': 'Mục trước',
    'toeic.practice.next': 'Mục tiếp',
    'toeic.practice.questions_in_part': 'Câu hỏi trong Part',
    'toeic.history.title': 'Lịch sử làm đề',
    'toeic.history.close': 'Đóng',
    'toeic.history.local': 'Kết quả được lưu trong trình duyệt này.',
    'toeic.history.empty': 'Bạn chưa có lượt làm đề nào. Kết quả sẽ xuất hiện ở đây sau khi nộp bài.',
    'toeic.history.read_error': 'Trình duyệt không đọc được lịch sử làm đề.',
    'toeic.history.save_error': 'Trình duyệt không lưu được lượt này vào lịch sử.',
    'toeic.history.score': '{correct}/{graded} câu đúng',
    'toeic.history.no_key': 'Chưa có đáp án để chấm',
    'toeic.history.details': '{wrong} sai · {unanswered} chưa trả lời',
    'toeic.history.ungraded': '{count} câu thiếu đáp án gốc',
    'toeic.history.duration': 'Thời gian làm bài {time}',
    'toeic.history.expired': 'Hết giờ',
    'toeic.history.interrupted': 'Gián đoạn khi phát âm thanh',

    // Auth modals & Settings
    'auth.title.login': 'Yêu cầu đăng nhập để sử dụng tính năng này',
    'auth.title.admin_login': 'Đăng nhập Quản trị viên',
    'auth.subtitle.admin_login': 'Chỉ dành cho tài khoản Admin đã được cấp quyền và xác nhận mã qua email.',
    'auth.title.verify_email_otp': 'Xác nhận mã từ Email',
    'auth.subtitle.verify_email_otp': 'Nhập mã xác nhận đã gửi về hộp thư email của bạn để hoàn tất đăng nhập.',
    'auth.title.forgot': 'Khôi phục mật khẩu',
    'auth.subtitle.forgot': 'Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.',
    'auth.title.recovery': 'Đặt lại mật khẩu mới',
    'auth.subtitle.recovery': 'Liên kết khôi phục đã được xác nhận.',
    'auth.title.verify_email': 'Xác nhận mã tạo tài khoản',
    'auth.subtitle.verify_email': 'Nhập mã 6 số đã gửi về email của bạn để hoàn tất tạo tài khoản.',
    'auth.notice.verify_signup': 'Đã gửi mã xác nhận 6 số tới {email}. Hãy mở hộp thư (kể cả mục Spam) và nhập mã bên dưới để hoàn tất đăng ký.',
    'auth.notice.signup_resent': 'Đã gửi lại mã xác nhận tới {email}. Hãy kiểm tra cả hộp thư Spam.',
    'auth.btn.verify_signup': 'Xác nhận tạo tài khoản',
    'auth.btn.resend_signup': 'Gửi lại mã xác nhận',
    'auth.err.otp_format': 'Mã xác nhận từ email phải gồm 6 đến 8 chữ số.',
    'auth.title.banned': 'Tài khoản đã bị khóa',
    'auth.title.pending': 'Tài khoản đang chờ phê duyệt',
    'auth.title.maintenance': 'Hệ thống đang bảo trì',
    'auth.title.forbidden': 'Không có quyền truy cập (403)',
    'auth.tab.login': 'Đăng nhập',
    'auth.tab.signup': 'Tạo tài khoản',
    'auth.label.name': 'Tên hiển thị',
    'auth.label.email': 'Email',
    'auth.label.password': 'Mật khẩu',
    'auth.label.confirm_password': 'Nhập lại mật khẩu',
    'auth.label.new_password': 'Mật khẩu mới',
    'auth.label.confirm_new_password': 'Nhập lại mật khẩu mới',
    'auth.label.email_otp': 'Mã xác nhận từ email',
    'auth.placeholder.name': 'Tên hiển thị của bạn',
    'auth.placeholder.email': 'Nhập email của bạn',
    'auth.placeholder.password': 'Nhập mật khẩu',
    'auth.placeholder.min8': 'Ít nhất 8 ký tự',
    'auth.placeholder.confirm': 'Nhập lại mật khẩu',
    'auth.placeholder.email_otp': 'Nhập mã số từ email',
    'auth.forgot_link': 'Quên mật khẩu?',
    'auth.back_login': '← Quay lại đăng nhập',
    'auth.btn.login': 'Đăng nhập',
    'auth.btn.signup': 'Tạo tài khoản',
    'auth.btn.send_reset': 'Gửi liên kết khôi phục qua email',
    'auth.btn.verify_email_otp': 'Xác nhận đăng nhập',
    'auth.btn.send_email_otp': 'Gửi mã xác nhận qua email',
    'auth.btn.resend_email_otp': 'Gửi lại mã qua email',
    'auth.btn.logout': 'Đăng xuất',
    'auth.btn.recheck': 'Kiểm tra lại',
    'auth.btn.close': 'Đóng',
    'auth.wall_footer_note': 'Bảo vệ bằng mật khẩu băm (bcrypt) + xác nhận mã Email',
    'auth.signup_locked_note': 'Chức năng này đang được bảo trì!!!',
    'auth.email_otp_link_hint': 'Mẹo: Nếu email chứa nút/liên kết đăng nhập thay vì mã số, bạn có thể bấm trực tiếp vào liên kết trong email để hoàn tất.',
    'auth.checking_admin': 'Đang kiểm tra quyền Quản trị viên & xác nhận Email…',
    'auth.checking_tool': 'Đang kiểm tra phiên đăng nhập và xác nhận Email…',
    'auth.eye_hover': 'Di chuột vào để xem mật khẩu',

    // Settings dialog
    'settings.title': 'Cài đặt tài khoản & hệ thống',
    'settings.subtitle_guest': 'Quản lý tài khoản, bảo mật xác nhận Email, ngôn ngữ và giao diện.',
    'settings.tab.account': 'Tài khoản',
    'settings.tab.security': 'Bảo mật',
    'settings.tab.history': 'Lịch sử đăng nhập',
    'settings.tab.appearance': 'Giao diện & Ngôn ngữ',
    'settings.tab.tool_prefs': 'Tùy chọn khác',
    'settings.not_logged_in': 'Bạn chưa đăng nhập',
    'settings.not_logged_in_desc': 'Đăng nhập (mật khẩu + mã xác nhận Email) để mở Trình luyện đề TOEIC và đồng bộ cài đặt, lịch sử đăng nhập.',
    'settings.not_logged_in_admin_desc': 'Đăng nhập bằng tài khoản Quản trị viên (Admin) kèm mã xác nhận Email.',
    'settings.login_or_signup': 'Đăng nhập / Tạo tài khoản',
    'settings.profile.title': 'Thông tin cá nhân',
    'settings.profile.email': 'Email tài khoản',
    'settings.profile.save': 'Cập nhật hồ sơ',
    'settings.profile.open_admin': 'Mở trang Quản trị',
    'settings.profile.verify_now': 'Xác nhận mã Email ngay',
    'settings.profile.badge_admin': 'Quản trị viên (Admin)',
    'settings.profile.badge_email_auth': 'Xác thực: Mã xác nhận Email',
    'settings.profile.badge_session_ok': 'Phiên hiện tại: Đã xác nhận Email',
    'settings.profile.badge_session_pending': 'Phiên hiện tại: Chờ xác nhận mã Email',
    'settings.profile.created_at': 'Ngày tạo:',

    // Appearance & Language tab
    'appearance.lang_title': 'Ngôn ngữ hiển thị',
    'appearance.lang_desc': 'Chuyển đổi giao diện giữa Tiếng Việt và Tiếng Anh ngay lập tức.',
    'appearance.lang_vi': 'Tiếng Việt',
    'appearance.lang_en': 'English',
    'appearance.theme_title': 'Chế độ giao diện',
    'appearance.theme_desc': 'Chọn tông màu Sáng, Tối hoặc tự động theo thiết bị của bạn.',
    'appearance.theme_light': 'Sáng',
    'appearance.theme_dark': 'Tối',
    'appearance.theme_system': 'Theo hệ thống',
    'appearance.accent_title': 'Màu nhấn chủ đạo',
    'appearance.accent_desc': 'Tùy chỉnh màu nhấn cho nút bấm, thẻ tiêu đề và các mục đang chọn.',
    'appearance.accent_default': 'Đất nung (Mặc định)',
    'appearance.accent_forest': 'Xanh rừng',
    'appearance.accent_ocean': 'Xanh đại dương',
    'appearance.font_title': 'Cỡ chữ hiển thị',
    'appearance.font_desc': 'Điều chỉnh độ lớn chữ phù hợp khi đọc đề hoặc quản trị.',
    'appearance.font_small': 'Nhỏ',
    'appearance.font_normal': 'Mặc định',
    'appearance.font_large': 'Lớn',
    'appearance.saved_cloud': 'Đã áp dụng và đồng bộ cài đặt giao diện & ngôn ngữ lên tài khoản.',
    'appearance.saved_local': 'Đã áp dụng cài đặt giao diện & ngôn ngữ trên trình duyệt này.',
    'appearance.reset': 'Khôi phục mặc định',

    // Admin Dashboard
    'admin.page_title': 'Trang Quản trị · nguyendaj36',
    'admin.kicker': 'Bảng điều khiển quản trị · Bảo vệ xác nhận Email',
    'admin.title': 'Trang quản trị hệ thống',
    'admin.refresh': '↻ Làm mới',
    'admin.loading': 'Đang tải…',
    'admin.tab.overview': 'Tổng quan',
    'admin.tab.users': 'Người dùng',
    'admin.tab.tools': 'Công cụ',
    'admin.tab.logs': 'Nhật ký & Kiểm toán',
    'admin.tab.settings': 'Cài đặt hệ thống',
    'admin.footer_note': '© 2026 nguyendaj36 · Khu vực quản trị được bảo vệ bằng Supabase RLS + xác nhận mã Email',
    'admin.identity': 'Đăng nhập với quyền Quản trị viên: {name} ({email}) · Đã xác nhận mã Email',
    'admin.pill.maintenance_on': 'Bảo trì: ĐANG BẬT',
    'admin.pill.system_ok': 'Hệ thống: Hoạt động',
    'admin.pill.signup_on': 'Đăng ký: Đang mở',
    'admin.pill.signup_off': 'Đăng ký: ĐÃ KHÓA',
    'admin.signup.lock_btn': 'Khóa tạo tài khoản mới',
    'admin.signup.unlock_btn': 'Mở lại tạo tài khoản mới',
    'admin.signup.locked_banner': 'Đã bật chặn tạo tài khoản mới (bấm Tạo tài khoản sẽ báo "Chức năng này đang được bảo trì!!!" và chặn trên máy chủ Supabase).',
    'admin.signup.unlocked_banner': 'Đã mở lại chức năng tạo tài khoản mới.',
    'admin.signup.status_locked': 'Đang khóa đăng ký',
    'admin.signup.status_open': 'Đang mở đăng ký',
    'admin.pill.approval_manual': 'Duyệt tài khoản: Thủ công',
    'admin.pill.otp_tab_on': 'Xác nhận Email mỗi tab: Bật',
    'admin.kpi.total_users': 'Tổng tài khoản',
    'admin.kpi.admins_sub': 'Gồm {count} quản trị viên (Admin)',
    'admin.kpi.active_users': 'Đang hoạt động',
    'admin.kpi.email_verified_sub': 'Email đã xác minh: {verified}/{total} ({pct}%)',
    'admin.kpi.pending': 'Chờ phê duyệt',
    'admin.kpi.pending_sub_has': 'Bấm để xem & duyệt tài khoản',
    'admin.kpi.pending_sub_empty': 'Không có yêu cầu tồn đọng',
    'admin.kpi.banned': 'Tài khoản bị khóa',
    'admin.kpi.banned_sub_has': 'Bấm để xem danh sách bị khóa',
    'admin.kpi.banned_sub_empty': 'Chưa có tài khoản nào bị khóa',
    'admin.kpi.logins_24h': 'Đăng nhập (24 giờ)',
    'admin.kpi.logins_7d': '7 ngày gần nhất: {count} lượt',
    'admin.kpi.failed_otp': 'Sai mã Email (24 giờ)',
    'admin.kpi.failed_otp_has': 'Bấm để kiểm tra nhật ký lỗi',
    'admin.kpi.failed_otp_empty': 'Chưa phát hiện lượt nhập sai',
    'admin.overview.system_status': 'Trạng thái hệ thống',
    'admin.overview.edit_settings': 'Chỉnh cài đặt',
    'admin.overview.recent_activity': 'Hoạt động gần đây',
    'admin.overview.view_all_logs': 'Xem toàn bộ nhật ký →',
    'admin.overview.latest_logins': 'Đăng nhập & xác thực mới nhất',
    'admin.overview.latest_audits': 'Thao tác quản trị gần nhất',
    'admin.users.title': 'Quản lý người dùng',
    'admin.users.subtitle': 'Hiển thị {shown} / {total} tài khoản. Mọi thay đổi đều được ghi vào nhật ký kiểm toán.',
    'admin.users.search': 'Tìm theo email, tên hiển thị hoặc ghi chú…',
    'admin.users.filter_all': 'Tất cả ({n})',
    'admin.users.filter_admin': 'Admin ({n})',
    'admin.users.filter_active': 'Hoạt động ({n})',
    'admin.users.filter_pending': 'Chờ duyệt ({n})',
    'admin.users.filter_banned': 'Bị khóa ({n})',
    'admin.users.filter_unverified': 'Chưa xác minh Email ({n})',
    'admin.users.col_account': 'Tài khoản',
    'admin.users.col_role': 'Vai trò & Trạng thái',
    'admin.users.col_security': 'Bảo mật',
    'admin.users.col_activity': 'Hoạt động',
    'admin.users.col_actions': 'Thao tác',
    'admin.users.approve_now': 'Duyệt ngay',
    'admin.users.manage': 'Quản lý',
    'admin.users.history': 'Lịch sử',
    'admin.tools.title': 'Quản lý công cụ',
    'admin.tools.subtitle': 'Bật (công khai), Tạm ngưng (vẫn hiện trên trang Công cụ nhưng bấm vào sẽ hiện thông báo), Ẩn (ẩn khỏi trang Công cụ nhưng vẫn mở được bằng link) hoặc Tắt (ẩn hoàn toàn và chặn truy cập bằng link).',
    'admin.tools.state_enabled': 'Bật',
    'admin.tools.state_suspended': 'Tạm ngưng',
    'admin.tools.state_hidden': 'Ẩn',
    'admin.tools.state_disabled': 'Tắt',
    'admin.tools.badge_enabled': 'Đang bật',
    'admin.tools.badge_suspended': 'Đang tạm ngưng',
    'admin.tools.badge_hidden': 'Đang ẩn (mở bằng link)',
    'admin.tools.badge_disabled': 'Đang tắt',
    'admin.tools.msg_placeholder': 'Thông báo hiển thị khi công cụ tạm ngưng hoặc bị tắt…',
    'admin.tools.save_msg': 'Lưu thông báo',
    'admin.tools.updated': 'Đã cập nhật công cụ "{name}" → {state}.',
    'admin.tools.msg_saved': 'Đã lưu thông báo tạm ngưng cho "{name}".',
    'admin.logs.title': 'Nhật ký đăng nhập & kiểm toán',
    'admin.logs.subtitle': 'Theo dõi mọi lượt đăng nhập, xác thực 2FA thất bại và thao tác quản trị (không thể tự sửa/xóa).',
    'admin.logs.subtab_logins': 'Lịch sử đăng nhập ({n})',
    'admin.logs.subtab_audits': 'Nhật ký quản trị ({n})',
    'admin.settings.title': 'Cài đặt hệ thống toàn trang',
    'admin.settings.subtitle': 'Áp dụng tức thì cho tất cả người dùng khi đăng ký hoặc mở công cụ TOEIC. Tài khoản Admin luôn bỏ qua chế độ bảo trì và chờ duyệt.',
    'admin.settings.save': 'Lưu cài đặt hệ thống',
    'admin.settings.saving': 'Đang lưu…',
  },
  en: {
    // Shared nav & footer
    'nav.skip': 'Skip to content',
    'nav.settings': '⚙ Settings',
    'nav.about': 'About',
    'nav.tools': 'Tools',
    'nav.toeic': 'TOEIC Practice',
    'nav.admin': 'Admin',
    'nav.back_tools': '← Tools',
    'footer.to_tools': 'Explore tools',
    'footer.to_about': 'Back to about',
    'footer.back_tools': '← Back to Tools',

    // Homepage
    'home.title': 'Home · nguyendaj36',
    'home.kicker': 'About me',
    'home.hello': 'Hello,',
    'home.iam': 'I am',
    'home.cta': 'Explore tools',

    // Catalog (/cong-cu/)
    'catalog.title': 'Tools · nguyendaj36',
    'catalog.heading_prefix': 'My ',
    'catalog.heading_em': 'tools.',
    'catalog.toeic.kicker': 'English Learning',
    'catalog.toeic.title': 'TOEIC Practice Suite',
    'catalog.toeic.desc': 'Save full tests with images, audio, and answer keys. Practice individual parts or take a full timed mock exam.',
    'catalog.toeic.collect': 'Collect & Save Tests',
    'catalog.toeic.practice': 'Practice',
    'catalog.nft.kicker': 'Blockchain · Ethereum Sepolia',
    'catalog.nft.title': 'ArtNFT Collection',
    'catalog.nft.desc': 'Explore digital artworks on Sepolia. Connect MetaMask to mint your artwork as an NFT or transfer NFTs to others.',
    'catalog.nft.open': 'Open ArtNFT',
    'catalog.nft.collection': 'View Collection',
    'catalog.next': 'Reserved for the next project',

    // TOEIC tool static chrome
    'toeic.tab.collect': 'Collect & Save',
    'toeic.tab.batch': 'Batch Download',
    'toeic.tab.practice': 'Practice',
    'toeic.collect.title': 'Collect & Save English Tests',
    'toeic.collect.desc': 'Paste a supported URL to extract questions, answers, images, and audio recordings.',
    'toeic.collect.url_label': 'Exercise page URL',
    'toeic.collect.fetch': 'Extract test',
    'toeic.collect.extension': 'Download Chrome Extension',
    'toeic.collect.web_example': 'Use sample URL',
    'toeic.collect.offline_example': 'View offline sample',
    'toeic.collect.results': 'Results',
    'toeic.collect.export_csv': 'Download CSV',
    'toeic.collect.export_json': 'Download JSON',
    'toeic.collect.status_idle': 'Multiple-choice and fill-in-the-blank questions will appear here.',
    'toeic.collect.exam_name': 'Exam folder name',
    'toeic.collect.save_exam': 'Choose folder & save test',
    'toeic.collect.save_zip': 'Save ZIP',
    'toeic.collect.enter_path': 'Enter folder path',
    'toeic.collect.cancel_picker': 'Cancel folder picker',
    'toeic.collect.parent_folder': 'Parent folder path',
    'toeic.batch.title': 'Batch Download TOEIC Tests',
    'toeic.batch.desc': 'Automatically scan all exams on study.thaylongtoeic.com, skip already-complete tests, submit attempts, capture review pages, and save each test locally.',
    'toeic.batch.folder': 'Destination folder',
    'toeic.batch.choose_folder': 'Choose folder…',
    'toeic.batch.student_code': 'Student access code (for student-only tests)',
    'toeic.batch.wait_seconds': 'Wait before submit (seconds)',
    'toeic.batch.reuse_completed': 'Reuse previously completed attempts (when available) to skip creating a new attempt',
    'toeic.batch.scan': 'Scan exam catalog',
    'toeic.batch.recheck': 'Recheck folder',
    'toeic.batch.list_title': 'Exam list',
    'toeic.batch.start': 'Start download',
    'toeic.batch.stop': 'Stop',
    'toeic.batch.retry_failed': 'Retry failed exams',
    'toeic.batch.summary_idle': 'Click "Scan exam catalog" to fetch all exams from study.thaylongtoeic.com.',
    'toeic.batch.issues_title': 'Attention required',
    'toeic.batch.clear_issues': 'Clear old error log',
    'toeic.batch.only_missing': 'Show only missing / incomplete / failed exams',
    'toeic.batch.select_missing': 'Select missing & incomplete',
    'toeic.batch.select_visible': 'Select filtered',
    'toeic.batch.clear_selection': 'Clear selection',
    'toeic.batch.done_title': 'Batch download complete',
    'toeic.batch.close': 'Close',
    'toeic.practice.title': 'Practice Exam',
    'toeic.practice.desc': 'Open a saved exam folder to study by Part or take a full timed mock test.',
    'toeic.practice.setup': 'Exam setup',
    'toeic.practice.open_exam': 'Choose exams folder',
    'toeic.practice.open_json': 'Open JSON file',
    'toeic.practice.library_idle': 'Choose the folder containing your saved exams to view the list.',
    'toeic.practice.saved_exam': 'Saved exam',
    'toeic.practice.mode': 'Practice mode',
    'toeic.practice.study': 'Study mode',
    'toeic.practice.study_desc': 'Pick any Part and replay each audio track as many times as you like.',
    'toeic.practice.mock': 'Full Mock Test',
    'toeic.practice.mock_desc': 'Complete the full exam. Questions/groups shuffle per Part. Listening auto-plays once, then moves to Reading.',
    'toeic.practice.pick_parts': 'Select Parts',
    'toeic.practice.all_parts': 'Select all',
    'toeic.practice.minutes': 'Study duration (minutes)',
    'toeic.practice.shuffle': 'Shuffle questions or groups within each Part',
    'toeic.practice.start': 'Start practice',
    'toeic.practice.finish': 'Submit exam',
    'toeic.practice.retry': 'New attempt',
    'toeic.practice.prev': 'Previous',
    'toeic.practice.next': 'Next',
    'toeic.practice.questions_in_part': 'Questions in Part',
    'toeic.history.title': 'Exam history',
    'toeic.history.close': 'Close',
    'toeic.history.local': 'Results are saved in this browser.',
    'toeic.history.empty': 'No attempts yet. Your results will appear here after you submit an exam.',
    'toeic.history.read_error': 'The browser could not read your exam history.',
    'toeic.history.save_error': 'The browser could not save this attempt to your history.',
    'toeic.history.score': '{correct}/{graded} correct',
    'toeic.history.no_key': 'No answer key available',
    'toeic.history.details': '{wrong} incorrect · {unanswered} unanswered',
    'toeic.history.ungraded': 'Missing answer keys: {count}',
    'toeic.history.duration': 'Time taken {time}',
    'toeic.history.expired': 'Time expired',
    'toeic.history.interrupted': 'Audio playback interrupted',

    // Auth modals & Settings
    'auth.title.login': 'Sign in required to use this feature',
    'auth.title.admin_login': 'Administrator Sign In',
    'auth.subtitle.admin_login': 'Restricted to authorized Admin accounts verified by email code.',
    'auth.title.verify_email_otp': 'Verify Email Code',
    'auth.subtitle.verify_email_otp': 'Enter the verification code sent to your email to complete sign in.',
    'auth.title.forgot': 'Reset password',
    'auth.subtitle.forgot': 'Enter your registered email to receive a password reset link.',
    'auth.title.recovery': 'Set a new password',
    'auth.subtitle.recovery': 'Your email recovery link has been verified.',
    'auth.title.verify_email': 'Verify Your New Account',
    'auth.subtitle.verify_email': 'Enter the 6-digit code sent to your email to finish creating your account.',
    'auth.notice.verify_signup': 'We sent a 6-digit verification code to {email}. Check your inbox (and Spam folder) and enter the code below.',
    'auth.notice.signup_resent': 'A new verification code was sent to {email}. Please check your inbox and Spam folder.',
    'auth.btn.verify_signup': 'Verify & complete sign up',
    'auth.btn.resend_signup': 'Resend verification code',
    'auth.err.otp_format': 'Verification code must be 6 to 8 digits.',
    'auth.title.banned': 'Account suspended',
    'auth.title.pending': 'Account pending approval',
    'auth.title.maintenance': 'System under maintenance',
    'auth.title.forbidden': 'Access denied (403)',
    'auth.tab.login': 'Sign in',
    'auth.tab.signup': 'Create account',
    'auth.label.name': 'Display name',
    'auth.label.email': 'Email',
    'auth.label.password': 'Password',
    'auth.label.confirm_password': 'Confirm password',
    'auth.label.new_password': 'New password',
    'auth.label.confirm_new_password': 'Confirm new password',
    'auth.label.email_otp': 'Email verification code',
    'auth.placeholder.name': 'Your display name',
    'auth.placeholder.email': 'Enter your email',
    'auth.placeholder.password': 'Enter your password',
    'auth.placeholder.min8': 'At least 8 characters',
    'auth.placeholder.confirm': 'Re-enter password',
    'auth.placeholder.email_otp': 'Enter code from email',
    'auth.forgot_link': 'Forgot password?',
    'auth.back_login': '← Back to sign in',
    'auth.btn.login': 'Sign in',
    'auth.btn.signup': 'Create account',
    'auth.btn.send_reset': 'Send recovery email',
    'auth.btn.verify_email_otp': 'Confirm sign in',
    'auth.btn.send_email_otp': 'Send code to email',
    'auth.btn.resend_email_otp': 'Resend email code',
    'auth.btn.logout': 'Sign out',
    'auth.btn.recheck': 'Check again',
    'auth.btn.close': 'Close',
    'auth.wall_footer_note': 'Protected by bcrypt + Email verification code',
    'auth.signup_locked_note': 'This feature is currently under maintenance!!!',
    'auth.email_otp_link_hint': 'Tip: If your email contains a confirmation link instead of a numeric code, click that link directly to complete sign in.',
    'auth.checking_admin': 'Verifying Administrator role & email session…',
    'auth.checking_tool': 'Checking sign-in session & email verification…',
    'auth.eye_hover': 'Hover to reveal password',

    // Settings dialog
    'settings.title': 'Account & System Settings',
    'settings.subtitle_guest': 'Manage account, email verification security, language, and appearance.',
    'settings.tab.account': 'Account',
    'settings.tab.security': 'Security',
    'settings.tab.history': 'Login History',
    'settings.tab.appearance': 'Appearance & Language',
    'settings.tab.tool_prefs': 'Tool Options',
    'settings.not_logged_in': 'You are not signed in',
    'settings.not_logged_in_desc': 'Sign in (password + email verification code) to unlock TOEIC tools and sync your preferences and login history.',
    'settings.not_logged_in_admin_desc': 'Sign in with an Administrator account and email verification code.',
    'settings.login_or_signup': 'Sign in / Create account',
    'settings.profile.title': 'Personal profile',
    'settings.profile.email': 'Account email',
    'settings.profile.save': 'Save profile',
    'settings.profile.open_admin': 'Open Admin Dashboard',
    'settings.profile.verify_now': 'Verify email code now',
    'settings.profile.badge_admin': 'Administrator (Admin)',
    'settings.profile.badge_email_auth': 'Verification: Email code',
    'settings.profile.badge_session_ok': 'Current session: Email Verified',
    'settings.profile.badge_session_pending': 'Current session: Awaiting Email Code',
    'settings.profile.created_at': 'Created:',

    // Appearance & Language tab
    'appearance.lang_title': 'Display Language',
    'appearance.lang_desc': 'Switch the interface between Vietnamese and English immediately.',
    'appearance.lang_vi': 'Tiếng Việt',
    'appearance.lang_en': 'English',
    'appearance.theme_title': 'Color Theme',
    'appearance.theme_desc': 'Choose Light, Dark, or match your device system setting.',
    'appearance.theme_light': 'Light',
    'appearance.theme_dark': 'Dark',
    'appearance.theme_system': 'System',
    'appearance.accent_title': 'Accent Color',
    'appearance.accent_desc': 'Customize the highlight color for buttons, headers, and active tabs.',
    'appearance.accent_default': 'Terracotta (Default)',
    'appearance.accent_forest': 'Forest Green',
    'appearance.accent_ocean': 'Ocean Blue',
    'appearance.font_title': 'Text Size',
    'appearance.font_desc': 'Adjust interface text scale for comfortable reading.',
    'appearance.font_small': 'Small',
    'appearance.font_normal': 'Default',
    'appearance.font_large': 'Large',
    'appearance.saved_cloud': 'Appearance and language settings applied and synced to your account.',
    'appearance.saved_local': 'Appearance and language settings applied on this browser.',
    'appearance.reset': 'Reset to defaults',

    // Admin Dashboard
    'admin.page_title': 'Admin Dashboard · nguyendaj36',
    'admin.kicker': 'Admin Control Panel · Email Code Protected',
    'admin.title': 'System Administration',
    'admin.refresh': '↻ Refresh',
    'admin.loading': 'Loading…',
    'admin.tab.overview': 'Overview',
    'admin.tab.users': 'Users',
    'admin.tab.tools': 'Tools',
    'admin.tab.logs': 'Logs & Audit',
    'admin.tab.settings': 'System Settings',
    'admin.footer_note': '© 2026 nguyendaj36 · Protected by Supabase RLS + Email verification code',
    'admin.identity': 'Signed in as Admin: {name} ({email}) · Verified via Email Code',
    'admin.pill.maintenance_on': 'Maintenance: ACTIVE',
    'admin.pill.system_ok': 'System: Operational',
    'admin.pill.signup_on': 'Signup: Open',
    'admin.pill.signup_off': 'Signup: LOCKED',
    'admin.signup.lock_btn': 'Block new signups',
    'admin.signup.unlock_btn': 'Allow new signups',
    'admin.signup.locked_banner': 'New account registration is now blocked (clicking Create account shows maintenance notice and Supabase Postgres rejects new signups).',
    'admin.signup.unlocked_banner': 'New account registration has been re-enabled.',
    'admin.signup.status_locked': 'Signups blocked',
    'admin.signup.status_open': 'Signups open',
    'admin.pill.approval_manual': 'Approval: Manual',
    'admin.pill.otp_tab_on': 'Email code per tab: On',
    'admin.kpi.total_users': 'Total Accounts',
    'admin.kpi.admins_sub': 'Includes {count} admin(s)',
    'admin.kpi.active_users': 'Active Accounts',
    'admin.kpi.email_verified_sub': 'Email verified: {verified}/{total} ({pct}%)',
    'admin.kpi.pending': 'Pending Approval',
    'admin.kpi.pending_sub_has': 'Click to review & approve',
    'admin.kpi.pending_sub_empty': 'No pending requests',
    'admin.kpi.banned': 'Suspended Accounts',
    'admin.kpi.banned_sub_has': 'Click to view suspended accounts',
    'admin.kpi.banned_sub_empty': 'No suspended accounts',
    'admin.kpi.logins_24h': 'Sign-ins (24h)',
    'admin.kpi.logins_7d': 'Last 7 days: {count} sign-ins',
    'admin.kpi.failed_otp': 'Failed Email Codes (24h)',
    'admin.kpi.failed_otp_has': 'Click to inspect failure logs',
    'admin.kpi.failed_otp_empty': 'No failed attempts detected',
    'admin.overview.system_status': 'System Status',
    'admin.overview.edit_settings': 'Edit Settings',
    'admin.overview.recent_activity': 'Recent Activity',
    'admin.overview.view_all_logs': 'View all logs →',
    'admin.overview.latest_logins': 'Latest sign-in & verification events',
    'admin.overview.latest_audits': 'Latest admin actions',
    'admin.users.title': 'User Management',
    'admin.users.subtitle': 'Showing {shown} / {total} accounts. Every change is recorded in the audit log.',
    'admin.users.search': 'Search by email, display name, or note…',
    'admin.users.filter_all': 'All ({n})',
    'admin.users.filter_admin': 'Admin ({n})',
    'admin.users.filter_active': 'Active ({n})',
    'admin.users.filter_pending': 'Pending ({n})',
    'admin.users.filter_banned': 'Suspended ({n})',
    'admin.users.filter_unverified': 'Email unverified ({n})',
    'admin.users.col_account': 'Account',
    'admin.users.col_role': 'Role & Status',
    'admin.users.col_security': 'Security',
    'admin.users.col_activity': 'Activity',
    'admin.users.col_actions': 'Actions',
    'admin.users.approve_now': 'Approve',
    'admin.users.manage': 'Manage',
    'admin.users.history': 'History',
    'admin.tools.title': 'Tool Management',
    'admin.tools.subtitle': 'Enable (public), Suspend (still visible on Tools page, shows a notice when clicked), Hide (unlisted: hidden from Tools catalog but accessible via direct link), or Disable (hidden and blocks direct link).',
    'admin.tools.state_enabled': 'Enable',
    'admin.tools.state_suspended': 'Suspend',
    'admin.tools.state_hidden': 'Hide',
    'admin.tools.state_disabled': 'Disable',
    'admin.tools.badge_enabled': 'Enabled',
    'admin.tools.badge_suspended': 'Suspended',
    'admin.tools.badge_hidden': 'Hidden (Unlisted)',
    'admin.tools.badge_disabled': 'Disabled',
    'admin.tools.msg_placeholder': 'Notice shown when this tool is suspended or disabled…',
    'admin.tools.save_msg': 'Save notice',
    'admin.tools.updated': 'Updated "{name}" → {state}.',
    'admin.tools.msg_saved': 'Saved disabled notice for "{name}".',
    'admin.logs.title': 'Sign-in & Audit Logs',
    'admin.logs.subtitle': 'Inspect all sign-in events, failed 2FA attempts, and immutable admin actions.',
    'admin.logs.subtab_logins': 'Sign-in History ({n})',
    'admin.logs.subtab_audits': 'Admin Audit ({n})',
    'admin.settings.title': 'Global System Settings',
    'admin.settings.subtitle': 'Applies immediately for all users on signup and TOEIC tools. Admins always bypass maintenance mode and manual approval.',
    'admin.settings.save': 'Save System Settings',
    'admin.settings.saving': 'Saving…',
  },
};

export function resolveTheme(theme, prefersDark = false) {
  if (theme === 'dark') return 'dark';
  if (theme === 'light') return 'light';
  return prefersDark ? 'dark' : 'light';
}

export function getCurrentLanguage() {
  return getLocalPreferences().language === 'en' ? 'en' : 'vi';
}

export function t(key, vars = null, lang = getCurrentLanguage()) {
  const dict = STRINGS[lang] || STRINGS.vi;
  let value = dict[key] ?? STRINGS.vi[key] ?? key;
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) {
      value = value.replaceAll(`{${k}}`, String(v));
    }
  }
  return value;
}

export function applyDocumentTranslations(lang = getCurrentLanguage()) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;

  const pageTitleKey = document.documentElement.dataset.i18nTitle || document.body?.dataset?.i18nTitle;
  if (pageTitleKey) document.title = t(pageTitleKey, null, lang);

  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.dataset.i18n;
    if (!key) return;
    const translated = t(key, null, lang);
    if (translated !== key) node.textContent = translated;
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
    const key = node.dataset.i18nPlaceholder;
    if (!key) return;
    const translated = t(key, null, lang);
    if (translated !== key) node.setAttribute('placeholder', translated);
  });

  document.querySelectorAll('[data-i18n-aria]').forEach((node) => {
    const key = node.dataset.i18nAria;
    if (!key) return;
    const translated = t(key, null, lang);
    if (translated !== key) node.setAttribute('aria-label', translated);
  });
}

let mediaQueryBound = false;
const uiListeners = new Set();

export function onUiPreferencesChange(fn) {
  uiListeners.add(fn);
  return () => uiListeners.delete(fn);
}

export function applyAppearanceAndLanguage(prefs = getLocalPreferences()) {
  if (typeof document === 'undefined') return;
  const prefersDark = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : false;
  const resolved = resolveTheme(prefs.theme, prefersDark);
  const root = document.documentElement;

  root.dataset.theme = resolved;
  root.dataset.themeChoice = prefs.theme || 'light';
  root.dataset.fontSize = prefs.fontSize || 'normal';
  root.dataset.accent = prefs.accent || 'default';

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', resolved === 'dark' ? '#131815' : '#f8f5ec');

  applyDocumentTranslations(prefs.language === 'en' ? 'en' : 'vi');

  for (const listener of uiListeners) {
    try { listener(prefs); } catch {}
  }
}

export function initAppearanceAndLanguage() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  applyAppearanceAndLanguage(getLocalPreferences());

  if (!mediaQueryBound) {
    mediaQueryBound = true;
    if (typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handleMq = () => {
        const current = getLocalPreferences();
        if (current.theme === 'system') applyAppearanceAndLanguage(current);
      };
      mq.addEventListener?.('change', handleMq);
    }
    window.addEventListener('nguyendaj36:prefs-changed', (ev) => {
      applyAppearanceAndLanguage(ev.detail || getLocalPreferences());
    });
    window.addEventListener('storage', (ev) => {
      if (ev.key === 'nguyendaj36-user-preferences') {
        applyAppearanceAndLanguage(getLocalPreferences());
      }
    });
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => applyAppearanceAndLanguage(getLocalPreferences()), { once: true });
    }
  }
}

initAppearanceAndLanguage();
