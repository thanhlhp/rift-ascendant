# Rift Ascendant – Prototype web

Prototype cho game hành động hầm ngục solo, lấy cảm hứng từ thể loại "hunter / gate".
Mục tiêu của bản này: kiểm chứng **combat tự động + người chơi chỉ điều khiển di chuyển** có vui hay không, trước khi port sang Unity.

▶ **Chơi thử:** https://thanhlhp.github.io/rift-ascendant/

## Nội dung prototype

- 2 role: **Cung Thủ** (chỉ bắn khi đứng yên) và **Chiến Binh** (cận chiến, chém được khi đang chạy)
- 2 nguyên tố: **Hỏa** (thiêu đốt) và **Băng** (làm chậm, đủ 3 tầng thì đóng băng)
- Phản ứng nguyên tố **Tan Chảy** (x1.8 sát thương), mở khi chọn nâng cấp *Song Nguyên Tố* (xuất hiện chắc chắn từ cấp 3 trong run)
- 1 cổng hạng E gồm 3 phòng quái và 1 phòng boss (Goblin Trưởng có 2 phase)
- 3 loại quái: Slime (đuổi theo), Goblin Cung (giữ khoảng cách và bắn), Sói Hang (báo trước rồi lao tới)
- Mỗi lần lên cấp: chọn 1 trong 3 nâng cấp (roguelite)
- Hit-stop, rung màn hình, số sát thương bay lên, vùng đỏ báo trước đòn đánh

## Điều khiển

- Bàn phím: **WASD** hoặc phím mũi tên
- Điện thoại / chuột: nhấn và kéo ở bất kỳ đâu trên màn hình (joystick nổi)
- Nhân vật tự đánh và tự tung skill

## Chạy ở máy

```bash
npm install
npm run dev      # mở http://localhost:5173
npm run build    # build ra thư mục dist/
```

Mỗi lần push lên nhánh `main`, GitHub Actions sẽ tự build và deploy lên GitHub Pages.

## Cấu trúc

```
src/
  data/        JSON: roles, elements, reactions, enemies, gate  -> sửa số cân bằng ở đây
  core/        Logic thuần TypeScript, KHÔNG dùng Phaser (port sang C# gần như 1:1)
    combat.ts       sát thương, hiệu ứng nguyên tố, phản ứng
    progression.ts  công thức EXP, chỉ số khởi đầu
    upgrades.ts     danh sách nâng cấp, random 3 lựa chọn
  game/        Phần hiển thị và input bằng Phaser 3
    MenuScene.ts    chọn role + nguyên tố
    GameScene.ts    vòng lặp gameplay, AI quái, phòng, HUD
    Joystick.ts     joystick nổi + bàn phím
```

## Ghi chú khi port sang Unity

| Web (prototype) | Unity |
| --- | --- |
| `src/data/*.json` | ScriptableObject (viết tool import JSON) |
| `src/core/*.ts` | Class C# thuần (không kế thừa MonoBehaviour) |
| `GameScene` vẽ bằng Graphics | Prefab, VFX Graph, object pooling |
| `MoveInput` | Input System + On-Screen Stick |
