# Gia Phả Gia Đình – Web riêng tư

## Những gì đã có trong bản web
- Giao diện mobile-first, có đăng nhập Supabase Auth.
- Cây gia phả hiển thị từ dữ liệu trên cloud; hồ sơ thành viên gồm tên, danh xưng, giới tính, năm sinh/mất, quê quán, ghi chú, ảnh, cha mẹ và vợ/chồng.
- Chủ sở hữu thêm/sửa/xóa trực tiếp; người thân chỉ gửi đề xuất thêm/sửa/xóa.
- Chủ sở hữu duyệt hoặc từ chối; dữ liệu chính thức chỉ thay đổi sau khi duyệt.
- Có trạng thái đề xuất; người thân có thể đề xuất xóa, chủ sở hữu mới quyết định. Có thể cài như PWA.

## Cần cấu hình một lần để đưa lên mạng
1. Tạo project Supabase riêng, đặt mật khẩu database mạnh.
2. Mở SQL Editor, chạy toàn bộ `schema.sql`.
3. Trong Authentication → Providers, bật Email. Tắt sign-ups công khai; chỉ owner mời người thân từ Authentication → Users → Invite user.
4. Tạo tài khoản owner trong Authentication → Users. Trong SQL Editor, tạo gia đình bằng lệnh: `insert into public.family_settings(family_name, owner_id) values ('Gia Phả Gia Đình', 'UUID_TAI_KHOAN_OWNER');` (thay UUID bằng User UID của tài khoản owner).
5. Điền Project URL và anon/public key vào `config.js`. Tuyệt đối không dùng service_role key trong web.
6. Deploy thư mục `web/` lên HTTPS static hosting (GitHub Pages, Cloudflare Pages hoặc Vercel).

## Lưu ý quan trọng
- Repository hiện tại là public; thư mục web chỉ chứa mã nguồn và khóa anon/public, không được chứa dữ liệu gia đình, mật khẩu hoặc service_role key.
- Bản web chưa thể đăng nhập/đồng bộ cho tới khi có project Supabase và cấu hình hai giá trị trong `config.js`.
- Sau khi mời từng người thân trong Authentication → Users → Invite user, lấy User UID và thêm quyền bằng SQL: `insert into public.family_access(family_id,user_id,role) values ('UUID_GIA_DINH','UUID_NGUOI_THAN','contributor');`. Không bật đăng ký công khai.
- Bản đầu này chưa tự sao lưu định kỳ, chưa nhập dữ liệu JSON từ APK, và chưa triển khai thành website trực tuyến. Cần cấu hình Supabase và hosting trước khi sử dụng thật.
- Cây web hiện là bản khởi đầu; cần kiểm thử với một vài tài khoản thử nghiệm và dữ liệu giả trước khi nhập gia phả thật.