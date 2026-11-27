# Rift Ascendant – bản web

Game hành động hầm ngục **solo**, combat tự động – người chơi chỉ điều khiển di chuyển.
Một thợ săn, chọn role + nguyên tố từ đầu, leo hạng từ E lên S và tiến hoá thành class lai.
Lấy cảm hứng từ thể loại "hunter / gate"; toàn bộ tên, nhân vật và nội dung là bản gốc.

▶ **Chơi ngay:** https://thanhlhp.github.io/rift-ascendant/

## Nội dung

| Hệ thống | Có trong bản này |
| --- | --- |
| Role | 6: Cung Thủ, Chiến Binh, Hộ Vệ, Sát Thủ, Pháp Sư, Triệu Hồi Sư – mỗi role có đánh thường, skill, tối thượng, bị động riêng |
| Nguyên tố | 6: Hỏa (thiêu đốt), Băng (làm chậm/đóng băng), Lôi (nảy sét), Phong (đẩy lùi, tăng tốc), Quang (đánh dấu, hồi máu), Ám (hút máu, làm yếu) |
| Phản ứng | Tan Chảy, Vỡ Vụn, Quá Tải, Bão Lửa, Lốc Sét, Hỗn Mang + Cộng Hưởng cho các cặp còn lại |
| Mốc tiến hoá | Lv20 tối thượng · Lv35 nguyên tố thứ 2 · Lv50 role phụ (class lai) · Lv75 tối thượng lai · Lv90 Thăng Hoa (nguyên tố 3 hoặc Thuần) |
| Class lai | Ma Kiếm Sĩ, Bóng Chủ, Thợ Săn Đêm, Thành Trì, Pháp Vương, Pháo Đài (các cặp khác dùng luật chung) |
| Cổng | 6 hạng E → S, mỗi cổng 1 nguyên tố (quái kháng nguyên tố đó, yếu nguyên tố khắc), boss riêng có 2 phase, biến thể ngẫu nhiên |
| Quái | 18 loại thường + 6 boss, 5 kiểu hành vi: đuổi, bắn xa, lao tới, tự nổ, boss |
| Thăng hạng | Hạ boss cổng đúng hạng + đạt level yêu cầu → mở cổng hạng tiếp theo |
| Chỉ số | Mỗi level +5 điểm vào Sức Mạnh / Nhanh Nhẹn / Thể Lực / Trí Lực / Cảm Quan, tẩy điểm miễn phí |
| Trang bị | 6 ô, 5 độ hiếm, dòng phụ ngẫu nhiên, dòng tăng sát thương nguyên tố, cường hoá +10, phân giải |
| Codex | 3 nhiệm vụ hằng ngày + thưởng điểm chỉ số, 5 nhiệm vụ ẩn mở danh hiệu có chỉ số |
| Trong cổng | Lên cấp chọn 1 trong 3 nâng cấp (roguelite), hit-stop, rung màn hình, vùng đỏ báo trước đòn |
| Lưu trữ | Tự lưu vào trình duyệt (localStorage) |

Tab **Cài đặt** có công cụ thử nghiệm (+level, lên thẳng các mốc 20/35/50/75/90, mở mọi cổng, thêm vàng/đồ) để test nhanh.

## Điều khiển

- Bàn phím: **WASD** / phím mũi tên, **Esc** tạm dừng
- Điện thoại / chuột: nhấn và kéo ở bất kỳ đâu trên màn hình (joystick nổi)
- Nhân vật tự đánh, tự tung skill và tối thượng. Role tầm xa chỉ đánh khi đứng yên.

## Chạy ở máy

```bash
npm install
npm run dev      # mở http://localhost:5173
npm run build    # build ra thư mục dist/
```

Mỗi lần push lên `main`, GitHub Actions tự build và deploy lên GitHub Pages.

## Cấu trúc

```
src/
  data/          JSON: roles, elements, reactions, hybrids, enemies, gate, modifiers, items, quests
  core/          Logic thuần TypeScript, KHÔNG dùng Phaser (port sang C# gần như 1:1)
    combat.ts       sát thương, aura nguyên tố, phản ứng, kháng/yếu
    progression.ts  level, điểm chỉ số, mốc tiến hoá, thăng hạng, tính chỉ số hero
    upgrades.ts     nâng cấp roguelite trong cổng
    items.ts        sinh trang bị, cường hoá, phân giải
    quests.ts       nhiệm vụ Codex hằng ngày + ẩn
    run.ts          áp kết quả 1 lần vào cổng lên save
    save.ts         lưu / tải tiến trình
  game/          Gameplay bằng Phaser 3 (GameScene, joystick)
  ui/            Hub ngoài cổng bằng HTML/CSS
```

## Ghi chú khi port sang Unity

| Web | Unity |
| --- | --- |
| `src/data/*.json` | ScriptableObject (viết tool import JSON) |
| `src/core/*.ts` | Class C# thuần (không kế thừa MonoBehaviour) |
| `GameScene` vẽ bằng Graphics | Prefab, VFX Graph, object pooling |
| `ui/hub.ts` | UI Toolkit hoặc uGUI |
| `MoveInput` | Input System + On-Screen Stick |
| `save.ts` (localStorage) | JSON mã hoá trong persistentDataPath / cloud save |
