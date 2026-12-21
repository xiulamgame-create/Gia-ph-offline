# Gia Phả Gia Đình – website gia phả riêng tư

## Chức năng trong website
- Đăng nhập bằng Supabase Auth; chỉ tài khoản đã được cấp quyền mới xem được dữ liệu.
- Sơ đồ cây theo cụm cha mẹ và con; thẻ có ảnh, danh xưng, năm sinh, tình trạng sống/mất.
- Hồ sơ thành viên: tên, danh xưng, giới tính, năm sinh/mất, quê quán, ghi chú, ảnh, cha/mẹ thứ nhất, cha/mẹ thứ hai và vợ/chồng.
- Chủ sở hữu thêm/sửa/xóa trực tiếp; thành viên cộng tác chỉ gửi đề xuất; chủ sở hữu duyệt hoặc từ chối.
- Cảnh báo khi một hồ sơ đã thay đổi sau thời điểm gửi đề xuất.
- Chủ sở hữu cấp hoặc thu hồi quyền người thân; người thân chỉ gửi đề xuất, không sửa trực tiếp dữ liệu chính thức.
- Nhật ký hoạt động; tải bản sao lưu JSON; khôi phục nhập gộp theo mã hồ sơ; in cây gia phả.
- Giao diện responsive cho điện thoại và máy tính.

## Cấu hình bảo mật
- config.js chỉ chứa URL Supabase, publishable/anon key và Family ID. Không bao giờ đưa service_role key vào trình duyệt.
- Tắt đăng ký tài khoản công khai. Chủ sở hữu mời tài khoản người thân trong Supabase Authentication → Users, sau đó cấp quyền trong tab Phân quyền của website bằng User ID.
- Migration migrations/2026-12-21-contributor-only-proposals.sql là lớp bảo vệ bổ sung nếu gia đình đang có hoặc sau này tạo tài khoản viewer (chỉ xem). Vai trò cấp qua website hiện tại chỉ là contributor, đúng theo quy tắc người thân được gửi đề xuất.
- Schema mới đầy đủ có trong schema.sql.

## Sao lưu và khôi phục
- Sao lưu tải về tệp JSON gồm hồ sơ thành viên, ảnh và đề xuất.
- Khôi phục dùng chế độ nhập gộp: cùng mã hồ sơ thì cập nhật; mã mới thì thêm. Không tự xóa hồ sơ đang có trên hệ thống.
- Nên giữ ít nhất hai bản sao lưu ở nơi riêng biệt.

## Giới hạn cần biết
- Website không tự gửi email mời tài khoản mới. Việc mời user phải thực hiện trong Supabase Authentication; sau đó dùng User ID để cấp quyền trong website. Ứng dụng không dùng khóa quản trị bí mật ở phía trình duyệt.
- Nhật ký là nhật ký thao tác của ứng dụng, không phải hệ thống kiểm toán bất biến cấp cơ sở dữ liệu.
- Khôi phục sao lưu là nhập gộp, không phải ghi đè/xóa toàn bộ dữ liệu.
