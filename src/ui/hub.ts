// Hub ngoài cổng (HTML): tạo hero, chọn cổng, phân điểm, mốc tiến hoá, trang bị, nhiệm vụ Codex.
// Khi port sang Unity: dựng lại bằng UI Toolkit / uGUI, logic vẫn gọi các hàm trong src/core.
import './hub.css';
import { ELEMENTS, ELEMENT_IDS, GATES, HYBRIDS, ROLES, ROLE_IDS, className, hybridKey } from '../core/gameData';
import {
  MAX_PLUS, RARITIES, SLOTS, SLOT_IDS, formatStat, generateItem, itemScore, mainValue, salvageValue, upgradeCost,
} from '../core/items';
import {
  MILESTONES, STAT_INFO, STAT_KEYS, addExp, computeHeroStats, gateUnlocked, hasMilestone, metaExpToNext,
  pendingChoices, powerScore, promotionStatus, rankName, tryPromote,
} from '../core/progression';
import { DAILY_REWARD, HIDDEN_QUESTS, ensureDaily, questGold } from '../core/quests';
import { applyRun, type RunSummary } from '../core/run';
import { clearSave, loadSave, newSave, writeSave } from '../core/save';
import type { ElementId, Item, RoleId, RunResult, SaveData, SlotId, StatKey } from '../core/types';

type Tab = 'gates' | 'hero' | 'gear' | 'codex' | 'settings';

export interface HubCallbacks {
  startRun: (save: SaveData, gateId: string) => void;
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const elTag = (e: ElementId) => `<span style="color:${ELEMENTS[e].color}">${ELEMENTS[e].icon} ${ELEMENTS[e].name}</span>`;

export class Hub {
  private root: HTMLElement;
  private save: SaveData | null;
  private tab: Tab = 'gates';
  private modal: string | null = null;
  private createRole: RoleId = 'archer';
  private createElement: ElementId = 'fire';
  private confirmReset = false;

  constructor(private cb: HubCallbacks) {
    this.root = document.createElement('div');
    this.root.id = 'hub';
    document.body.appendChild(this.root);
    this.root.addEventListener('click', (ev) => this.onClick(ev));
    this.save = loadSave();
    if (this.save) {
      ensureDaily(this.save, Math.random);
      writeSave(this.save);
    }
    this.render();
  }

  show(): void {
    this.root.classList.remove('hidden');
    this.render();
  }

  hide(): void {
    this.root.classList.add('hidden');
  }

  /** Nhận kết quả run từ GameScene. */
  finishRun(r: RunResult): void {
    if (!this.save) return;
    const sum = applyRun(this.save, r, Math.random);
    writeSave(this.save);
    this.modal = this.summaryHtml(r, sum);
    this.show();
  }

  private persist(): void {
    if (this.save) writeSave(this.save);
    this.render();
  }

  // ============================================================ render

  private render(): void {
    if (!this.save) {
      this.root.innerHTML = this.createHtml();
      return;
    }
    const body =
      this.tab === 'gates' ? this.gatesHtml()
        : this.tab === 'hero' ? this.heroHtml()
          : this.tab === 'gear' ? this.gearHtml()
            : this.tab === 'codex' ? this.codexHtml()
              : this.settingsHtml();
    const s = this.save;
    const pend = pendingChoices(s).length;
    const dailyReady = s.daily.quests.filter((q) => q.progress >= q.target && !q.claimed).length + (this.dailyRewardReady() ? 1 : 0);
    const tab = (id: Tab, ic: string, label: string, badge = 0) =>
      `<button data-a="tab" data-v="${id}" class="${this.tab === id ? 'on' : ''}"><span class="ic">${ic}</span>${label}${badge ? `<span class="badge">${badge}</span>` : ''}</button>`;
    this.root.innerHTML = `
      <div class="wrap">
        ${this.headerHtml()}
        ${body}
      </div>
      <div class="tabs">
        ${tab('gates', '🌀', 'Cổng')}
        ${tab('hero', '🧍', 'Nhân vật', pend + (s.statPoints > 0 ? 1 : 0))}
        ${tab('gear', '🎒', 'Trang bị')}
        ${tab('codex', '📜', 'Codex', dailyReady)}
        ${tab('settings', '⚙️', 'Cài đặt')}
      </div>
      ${this.modal ? `<div class="modal-bg" data-a="closeBg"><div class="modal">${this.modal}</div></div>` : ''}
    `;
  }

  private headerHtml(): string {
    const s = this.save!;
    const st = computeHeroStats(s);
    const need = metaExpToNext(s.level);
    const els = [s.element, s.secondElement].filter(Boolean).map((e) => elTag(e as ElementId)).join(' + ');
    return `
      <div class="header">
        <div class="row between">
          <div class="row"><span class="rank">${rankName(s.rank)}</span>
            <div><h3>${ROLES[s.role].icon} ${className(s.role, s.subRole)} · Lv ${s.level}</h3><div class="small">${els}</div></div>
          </div>
          <div style="text-align:right"><div class="gold">💰 ${s.gold.toLocaleString('vi-VN')}</div><div class="small muted">Lực chiến ${powerScore(st).toLocaleString('vi-VN')}</div></div>
        </div>
        <div class="bar" style="margin-top:6px"><div style="width:${s.level >= 100 ? 100 : (s.exp / need) * 100}%"></div></div>
        <div class="small muted">EXP ${s.level >= 100 ? 'MAX' : `${s.exp.toLocaleString('vi-VN')} / ${need.toLocaleString('vi-VN')}`}</div>
      </div>
      ${pendingChoices(s).length ? `<div class="banner codex">[ CODEX ] Có mốc tiến hoá đang chờ bạn chọn. <button class="small" data-a="tab" data-v="hero">Xem</button></div>` : ''}
    `;
  }

  // ------------------------------------------------------------ tạo hero

  private createHtml(): string {
    const r = ROLES[this.createRole];
    const e = ELEMENTS[this.createElement];
    return `
      <div class="wrap">
        <h1>RIFT ASCENDANT</h1>
        <p class="muted">Một thợ săn. Một lựa chọn. Leo từ hạng E lên S.</p>
        <h2 class="codex">[ CODEX ] Chọn role gốc</h2>
        <div class="grid3">
          ${ROLE_IDS.map((id) => `<div class="card click ${id === this.createRole ? 'sel' : ''}" data-a="cRole" data-v="${id}" style="text-align:center"><div style="font-size:26px">${ROLES[id].icon}</div>${ROLES[id].name}</div>`).join('')}
        </div>
        <div class="card"><b>${r.icon} ${r.name}</b><p class="muted">${r.desc}</p>
          <p class="small">Skill: <b>${r.skill.name}</b> · Tối thượng (Lv20): <b>${r.ultimate.name}</b> · Bị động: <b>${r.passive.name}</b> (${r.passive.desc})</p>
          <p class="small muted">Máu ${r.maxHp} · ATK ${r.atk} · ${r.attackWhileMoving ? 'Đánh khi đang chạy' : 'Chỉ đánh khi đứng yên'}</p></div>
        <h2 class="codex">[ CODEX ] Chọn nguyên tố gốc</h2>
        <div class="grid3">
          ${ELEMENT_IDS.map((id) => `<div class="card click ${id === this.createElement ? 'sel' : ''}" data-a="cEl" data-v="${id}" style="text-align:center;color:${ELEMENTS[id].color}"><div style="font-size:24px">${ELEMENTS[id].icon}</div>${ELEMENTS[id].name}</div>`).join('')}
        </div>
        <div class="card"><b style="color:${e.color}">${e.icon} ${e.name}</b><p class="muted">${e.desc}</p></div>
        <p class="small muted">Role gốc và nguyên tố gốc là vĩnh viễn. Level 35 mở nguyên tố thứ 2, level 50 mở role phụ để ghép thành class lai.</p>
        <button class="big primary" data-a="create">THỨC TỈNH</button>
      </div>`;
  }

  // ------------------------------------------------------------ cổng

  private gatesHtml(): string {
    const s = this.save!;
    const p = promotionStatus(s);
    let trial = '';
    if (p.nextGate) {
      trial = p.needBoss
        ? `Thi Thăng Hạng: hạ boss <b>Cổng ${rankName(s.rank)}</b> và đạt <b>Lv ${p.nextGate.minLevel}</b> để lên hạng ${p.nextGate.rank}.`
        : `Đã qua Thi Thăng Hạng. Đạt <b>Lv ${p.nextGate.minLevel}</b> để lên hạng ${p.nextGate.rank}.`;
    } else trial = 'Bạn đã là Thợ Săn hạng S.';
    return `
      <h2>Cổng đang mở</h2>
      <div class="card small codex">${trial}</div>
      ${GATES.map((g, i) => {
        const open = gateUnlocked(s, i);
        const el = g.element;
        const aff = el ? `Quái ${elTag(el)} · kháng ${ELEMENTS[el].name}, yếu ${elTag(ELEMENTS[el].weakTo)}` : 'Không thuộc tính';
        const warn = open && s.level < g.minLevel ? `<span class="bad small"> (khuyến nghị Lv ${g.minLevel})</span>` : '';
        return `<div class="card ${open ? '' : 'locked'}">
          <div class="row between"><div class="row"><span class="rank">${g.rank}</span><div><h3>${g.name}</h3><div class="small">${aff}</div></div></div>
          ${open ? `<button class="primary" data-a="enter" data-v="${g.id}">Vào cổng</button>` : `<span class="small muted">🔒 Cần hạng ${g.rank}</span>`}</div>
          <p class="small muted">Lv ${g.minLevel}+${warn} · ${g.rooms} phòng + boss · ${g.modifiers} biến thể ngẫu nhiên · Đồ bậc ${g.itemTier}</p>
        </div>`;
      }).join('')}`;
  }

  // ------------------------------------------------------------ nhân vật

  private heroHtml(): string {
    const s = this.save!;
    const st = computeHeroStats(s);
    const r = ROLES[s.role];
    const sub = s.subRole ? ROLES[s.subRole] : null;
    const hk = hybridKey(s.role, s.subRole);
    const msRows = MILESTONES.map((m) => {
      const reached = s.level >= m.level;
      let status = reached ? '<span class="good">✓ Đã mở</span>' : `<span class="muted">Lv ${m.level}</span>`;
      if (m.id === 'dualElement' && s.secondElement) status = elTag(s.secondElement);
      if (m.id === 'subRole' && s.subRole) status = `${ROLES[s.subRole].icon} ${ROLES[s.subRole].name}`;
      if (m.id === 'ascend' && s.ascension) status = s.ascension === 'pure' ? 'Thuần Nguyên Tố' : `Nguyên tố 3: ${elTag(s.thirdElement!)}`;
      const needChoice = pendingChoices(s).includes(m.id);
      return `<div class="card ${reached ? '' : 'locked'}"><div class="row between"><h3>Lv ${m.level} · ${m.name}</h3><div class="small">${status}</div></div>
        <p class="small muted">${m.desc}</p>${needChoice ? `<button class="primary small" data-a="choose" data-v="${m.id}">Chọn ngay</button>` : ''}</div>`;
    }).join('');
    const statRows = STAT_KEYS.map(
      (k) => `<tr><td><b>${STAT_INFO[k].name}</b> <span class="muted small">${STAT_INFO[k].desc}</span></td>
        <td style="white-space:nowrap">${s.stats[k]}
        <button class="small" data-a="stat" data-v="${k}" data-n="1" ${s.statPoints < 1 ? 'disabled' : ''}>+1</button>
        <button class="small" data-a="stat" data-v="${k}" data-n="5" ${s.statPoints < 5 ? 'disabled' : ''}>+5</button></td></tr>`,
    ).join('');
    const spent = STAT_KEYS.reduce((a, k) => a + s.stats[k], 0);
    return `
      <h2>${r.icon} ${className(s.role, s.subRole)}</h2>
      <div class="card">
        <p><b>Role gốc:</b> ${r.name} – <span class="muted small">${r.desc}</span></p>
        <p class="small">Skill: <b>${r.skill.name}</b> · Tối thượng: <b>${r.ultimate.name}</b> ${hasMilestone(s, 'ultimate') ? '' : '<span class="muted">(Lv 20)</span>'} · Bị động: <b>${r.passive.name}</b> (${r.passive.desc})</p>
        ${sub ? `<p><b>Role phụ:</b> ${sub.name} – skill <b>${sub.skill.name}</b>, bị động <b>${sub.passive.name}</b> (${sub.passive.desc})</p>` : ''}
        ${hk ? `<p class="gold"><b>Class lai ${HYBRIDS[hk].name}:</b> ${HYBRIDS[hk].desc}</p>` : ''}
        <p><b>Nguyên tố:</b> ${[s.element, s.secondElement].filter(Boolean).map((e) => elTag(e as ElementId)).join(' + ')}</p>
      </div>
      <h2>Điểm chỉ số <span class="gold">(${s.statPoints} chưa dùng)</span></h2>
      <div class="card"><table class="stats">${statRows}</table>
        <div class="row" style="margin-top:8px"><button class="small" data-a="resetStats" ${spent === 0 ? 'disabled' : ''}>Tẩy điểm (miễn phí)</button>
        <span class="small muted">Mỗi level +5 điểm. Nhiệm vụ Codex thưởng thêm điểm.</span></div>
      </div>
      <h2>Chỉ số chiến đấu</h2>
      <div class="card"><table class="stats">
        <tr><td>Máu</td><td>${st.maxHp}</td></tr>
        <tr><td>ATK</td><td>${Math.round(st.atk)}</td></tr>
        <tr><td>Tốc đánh</td><td>${(1 / st.atkInterval).toFixed(2)} đòn/giây</td></tr>
        <tr><td>Chí mạng</td><td>${pct(st.critChance)} · x${st.critMult.toFixed(2)}</td></tr>
        <tr><td>Giáp / Giảm sát thương</td><td>${Math.round(st.armor)} / ${pct(st.damageReduction)}</td></tr>
        <tr><td>Né</td><td>${pct(st.dodge)}</td></tr>
        <tr><td>Sát thương nguyên tố</td><td>+${pct(st.elementDmg)}</td></tr>
        <tr><td>Tốc chạy</td><td>${Math.round(st.moveSpeed)}</td></tr>
        <tr><td>Hệ số sát thương</td><td>x${st.dmgMult.toFixed(2)}</td></tr>
      </table></div>
      <h2>Mốc tiến hoá</h2>
      ${msRows}`;
  }

  private choiceModal(id: string): string {
    const s = this.save!;
    if (id === 'dualElement') {
      return `<h2 class="codex">[ CODEX ] Song Nguyên Tố</h2><p class="muted small">Đòn đánh sẽ luân phiên ${ELEMENTS[s.element].name} và nguyên tố mới, tự kích phản ứng.</p>
        ${ELEMENT_IDS.filter((e) => e !== s.element).map((e) => `<button class="choice" data-a="pick2nd" data-v="${e}">${elTag(e)} <span class="muted small">– ${ELEMENTS[e].desc}</span></button>`).join('')}
        <button class="small" data-a="close">Để sau</button>`;
    }
    if (id === 'subRole') {
      return `<h2 class="codex">[ CODEX ] Song Hệ</h2><p class="muted small">Học skill + bị động của role phụ. Một số cặp mở class lai đặc biệt.</p>
        ${ROLE_IDS.filter((r) => r !== s.role).map((r) => {
          const hk = hybridKey(s.role, r);
          return `<button class="choice" data-a="pickSub" data-v="${r}">${ROLES[r].icon} <b>${ROLES[r].name}</b> → ${hk ? `<span class="gold">${HYBRIDS[hk].name}</span><br><span class="small muted">${HYBRIDS[hk].desc}</span>` : `<span class="muted">${ROLES[s.role].name} / ${ROLES[r].name}</span>`}<br><span class="small muted">Skill ${ROLES[r].skill.name} · ${ROLES[r].passive.desc}</span></button>`;
        }).join('')}
        <button class="small" data-a="close">Để sau</button>`;
    }
    if (id === 'ascend') {
      const used = [s.element, s.secondElement];
      return `<h2 class="codex">[ CODEX ] Thăng Hoa</h2>
        <button class="choice" data-a="pickPure"><b>Thuần Nguyên Tố</b><br><span class="small muted">+30% sát thương, không còn phản ứng nguyên tố.</span></button>
        <p class="small muted">Hoặc chọn nguyên tố thứ 3 (bị động: mỗi đòn thứ 3 gắn thêm aura):</p>
        ${ELEMENT_IDS.filter((e) => !used.includes(e)).map((e) => `<button class="choice" data-a="pick3rd" data-v="${e}">${elTag(e)}</button>`).join('')}
        <button class="small" data-a="close">Để sau</button>`;
    }
    return '';
  }

  // ------------------------------------------------------------ trang bị

  private itemCell(it: Item, action: string): string {
    const rd = RARITIES[it.rarity];
    return `<div class="card click item" data-a="${action}" data-v="${it.id}" style="border-color:${rd.color}">
      <div class="ic">${SLOTS[it.slot].icon}</div><div style="color:${rd.color}">${it.name}${it.plus ? ` +${it.plus}` : ''}</div><div class="muted">Bậc ${it.tier}</div></div>`;
  }

  private gearHtml(): string {
    const s = this.save!;
    const slots = SLOT_IDS.map((sl) => {
      const it = s.equipped[sl];
      if (!it) return `<div class="card slot locked"><div class="ic">${SLOTS[sl].icon}</div><div class="small muted">${SLOTS[sl].name}<br>(trống)</div></div>`;
      return this.itemCell(it, 'item');
    }).join('');
    const inv = s.inventory.slice().sort((a, b) => b.rarity - a.rarity || b.tier - a.tier);
    return `
      <h2>Đang trang bị</h2>
      <div class="grid3">${slots}</div>
      <h2>Túi đồ (${s.inventory.length}/60)</h2>
      <div class="row wrapflex" style="margin-bottom:8px">
        <button class="small" data-a="autoEquip">Tự mặc đồ tốt nhất</button>
        <button class="small warn" data-a="salvageLow">Phân giải đồ Thường + Tốt</button>
      </div>
      ${inv.length ? `<div class="inv">${inv.map((it) => this.itemCell(it, 'item')).join('')}</div>` : '<p class="muted">Chưa có đồ. Chinh phục cổng để nhận trang bị.</p>'}`;
  }

  private itemModal(id: number): string {
    const s = this.save!;
    const equippedSlot = SLOT_IDS.find((sl) => s.equipped[sl]?.id === id);
    const it = equippedSlot ? s.equipped[equippedSlot]! : s.inventory.find((x) => x.id === id);
    if (!it) return '';
    const rd = RARITIES[it.rarity];
    const cur = s.equipped[it.slot];
    const lines = (x: Item) =>
      [formatStat(x.main.stat, mainValue(x)), ...x.subs.map((sb) => formatStat(sb.stat, sb.value)),
        ...(x.elemTag ? [`+${(x.elemTag.value * 100).toFixed(0)}% sát thương ${ELEMENTS[x.elemTag.element].name}`] : [])]
        .map((l) => `<div>${l}</div>`).join('');
    const cost = upgradeCost(it);
    return `
      <h2 style="color:${rd.color}">${SLOTS[it.slot].icon} ${it.name}${it.plus ? ` +${it.plus}` : ''}</h2>
      <p class="small muted">${SLOTS[it.slot].name} · ${rd.name} · Bậc ${it.tier}</p>
      <div class="card">${lines(it)}</div>
      ${!equippedSlot && cur ? `<p class="small muted">Đang mặc: ${cur.name}${cur.plus ? ` +${cur.plus}` : ''}</p><div class="card small muted">${lines(cur)}</div>` : ''}
      ${it.elemTag && ![s.element, s.secondElement].includes(it.elemTag.element) ? '<p class="small bad">Dòng nguyên tố này chỉ có tác dụng khi bạn có nguyên tố đó.</p>' : ''}
      <div class="row wrapflex">
        ${equippedSlot ? `<button data-a="unequip" data-v="${it.id}">Tháo</button>` : `<button class="primary" data-a="equip" data-v="${it.id}">Mặc</button>`}
        <button data-a="upgrade" data-v="${it.id}" ${it.plus >= MAX_PLUS || s.gold < cost ? 'disabled' : ''}>Cường hoá (${cost} 💰)</button>
        ${equippedSlot ? '' : `<button class="warn" data-a="salvage" data-v="${it.id}">Phân giải (+${salvageValue(it)} 💰)</button>`}
        <button data-a="close">Đóng</button>
      </div>`;
  }

  // ------------------------------------------------------------ codex

  private dailyRewardReady(): boolean {
    const d = this.save!.daily;
    return !d.rewardClaimed && d.quests.length > 0 && d.quests.every((q) => q.claimed);
  }

  private codexHtml(): string {
    const s = this.save!;
    const quests = s.daily.quests.map((q, i) => {
      const done = q.progress >= q.target;
      return `<div class="card"><div class="row between"><span>${q.text}</span><span class="small">${q.progress}/${q.target}</span></div>
        <div class="bar green" style="margin:6px 0"><div style="width:${(q.progress / q.target) * 100}%"></div></div>
        ${q.claimed ? '<span class="small good">✓ Đã nhận</span>' : `<button class="small ${done ? 'primary' : ''}" data-a="claimQ" data-v="${i}" ${done ? '' : 'disabled'}>Nhận ${questGold(q)} 💰</button>`}</div>`;
    }).join('');
    const hidden = HIDDEN_QUESTS.map((h) => {
      const done = s.hiddenDone.includes(h.id);
      const on = s.title === h.id;
      return `<div class="card ${done ? '' : 'locked'}"><div class="row between"><h3>${done ? `🏷️ ${h.title}` : '??? Nhiệm vụ ẩn'}</h3>
        ${done ? `<button class="small ${on ? 'primary' : ''}" data-a="title" data-v="${h.id}">${on ? 'Đang dùng' : 'Dùng danh hiệu'}</button>` : ''}</div>
        <p class="small muted">${done ? `${h.text} · <span class="gold">${h.bonusText}</span>` : 'Kích hoạt bằng một hành động đặc biệt trong cổng...'}</p></div>`;
    }).join('');
    return `
      <h2 class="codex">[ CODEX ] Nhiệm vụ hằng ngày</h2>
      <p class="small muted">Làm mới mỗi ngày. Hoàn thành cả 3 để nhận ${DAILY_REWARD.statPoints} điểm chỉ số + ${DAILY_REWARD.gold} 💰.</p>
      ${quests}
      <button class="big ${this.dailyRewardReady() ? 'primary' : ''}" data-a="claimDaily" ${this.dailyRewardReady() ? '' : 'disabled'}>
        ${s.daily.rewardClaimed ? '✓ Đã nhận thưởng hôm nay' : 'Nhận thưởng hằng ngày'}</button>
      <h2 class="codex">[ CODEX ] Nhiệm vụ ẩn & danh hiệu</h2>
      ${hidden}
      <h2>Thống kê</h2>
      <div class="card small"><table class="stats">
        <tr><td>Số lần vào cổng</td><td>${s.totals.runs}</td></tr><tr><td>Cổng đã chinh phục</td><td>${s.totals.clears}</td></tr>
        <tr><td>Quái đã hạ</td><td>${s.totals.kills}</td></tr><tr><td>Boss đã hạ</td><td>${s.totals.bosses}</td></tr>
        <tr><td>Phản ứng nguyên tố</td><td>${s.totals.reactions}</td></tr></table></div>`;
  }

  // ------------------------------------------------------------ cài đặt

  private settingsHtml(): string {
    return `
      <h2>Cài đặt</h2>
      <div class="card"><p class="small muted">Tiến trình được lưu tự động trong trình duyệt này.</p>
        <button class="warn" data-a="reset">${this.confirmReset ? 'Bấm lần nữa để XOÁ toàn bộ và tạo hero mới' : 'Tạo hero mới (xoá tiến trình)'}</button></div>
      <h2>Công cụ thử nghiệm (prototype)</h2>
      <div class="card"><p class="small muted">Dùng để test nhanh các mốc tiến hoá và cổng cao.</p>
        <div class="row wrapflex">
          <button class="small" data-a="devLv" data-v="1">+1 level</button>
          <button class="small" data-a="devLv" data-v="10">+10 level</button>
          ${[20, 35, 50, 75, 90].map((l) => `<button class="small" data-a="devTo" data-v="${l}">Lên Lv ${l}</button>`).join('')}
          <button class="small" data-a="devGold">+5000 💰</button>
          <button class="small" data-a="devRank">Mở tất cả cổng</button>
          <button class="small" data-a="devItems">+5 đồ ngẫu nhiên</button>
        </div></div>
      <div class="card small muted">Rift Ascendant – prototype web (Phaser 3 + TypeScript). Lấy cảm hứng từ thể loại hunter/gate; toàn bộ tên và nội dung là bản gốc.</div>`;
  }

  // ------------------------------------------------------------ kết quả run

  private summaryHtml(r: RunResult, sum: RunSummary): string {
    const s = this.save!;
    const items = sum.items.map((it) => `<span class="pill" style="color:${RARITIES[it.rarity].color}">${SLOTS[it.slot].icon} ${it.name}</span>`).join('');
    const titles = sum.titles.map((id) => HIDDEN_QUESTS.find((h) => h.id === id)?.title).filter(Boolean);
    return `
      <h2 class="${r.win ? 'good' : 'bad'}">${r.win ? 'CỔNG ĐÃ ĐƯỢC CHINH PHỤC' : 'CHƯA CHINH PHỤC ĐƯỢC CỔNG'}</h2>
      <p class="small muted">Cổng ${r.gateId} · ${r.kills} quái · ${r.reactions} phản ứng · ${Math.round(r.timeSec)} giây</p>
      <div class="card">
        <p>+${sum.exp.toLocaleString('vi-VN')} EXP ${sum.levelsGained ? `<b class="good">· Lên ${sum.levelsGained} level! (Lv ${s.level}, +${sum.levelsGained * 5} điểm)</b>` : ''}</p>
        <p class="gold">+${sum.gold.toLocaleString('vi-VN')} vàng</p>
        ${items ? `<p>Trang bị: ${items}</p>` : ''}
      </div>
      ${sum.promotedTo ? `<div class="banner codex">[ CODEX ] Thi Thăng Hạng thành công! Bạn là Thợ Săn hạng <b>${sum.promotedTo}</b>.</div>` : ''}
      ${sum.promotionBlocked ? `<div class="card small">${sum.promotionBlocked}</div>` : ''}
      ${titles.length ? `<div class="banner codex">[ CODEX ] Nhiệm vụ ẩn hoàn thành! Danh hiệu mới: <b>${titles.join(', ')}</b></div>` : ''}
      ${pendingChoices(s).length ? '<div class="banner codex">[ CODEX ] Mốc tiến hoá mới đã mở – vào tab Nhân vật để chọn.</div>' : ''}
      <button class="big primary" data-a="close">Tiếp tục</button>`;
  }

  // ============================================================ sự kiện

  private onClick(ev: MouseEvent): void {
    const el = (ev.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
    if (!el) return;
    const a = el.dataset.a!;
    const v = el.dataset.v ?? '';
    if (a === 'closeBg' && ev.target !== el) return;
    this.handle(a, v, el);
  }

  private handle(a: string, v: string, el: HTMLElement): void {
    if (a === 'cRole') {
      this.createRole = v as RoleId;
      return this.render();
    }
    if (a === 'cEl') {
      this.createElement = v as ElementId;
      return this.render();
    }
    if (a === 'create') {
      this.save = newSave(this.createRole, this.createElement);
      ensureDaily(this.save, Math.random);
      this.tab = 'gates';
      return this.persist();
    }
    const s = this.save;
    if (!s) return;
    if (a !== 'reset') this.confirmReset = false;
    switch (a) {
      case 'tab':
        this.tab = v as Tab;
        this.modal = null;
        this.root.scrollTop = 0;
        break;
      case 'close':
      case 'closeBg':
        this.modal = null;
        break;
      case 'enter':
        this.modal = null;
        this.hide();
        this.cb.startRun(s, v);
        return;
      case 'stat': {
        const n = Math.min(Number(el.dataset.n ?? 1), s.statPoints);
        s.stats[v as StatKey] += n;
        s.statPoints -= n;
        break;
      }
      case 'resetStats':
        for (const k of STAT_KEYS) {
          s.statPoints += s.stats[k];
          s.stats[k] = 0;
        }
        break;
      case 'choose':
        this.modal = this.choiceModal(v);
        break;
      case 'pick2nd':
        s.secondElement = v as ElementId;
        this.modal = null;
        break;
      case 'pickSub':
        s.subRole = v as RoleId;
        this.modal = null;
        break;
      case 'pickPure':
        s.ascension = 'pure';
        this.modal = null;
        break;
      case 'pick3rd':
        s.ascension = 'third';
        s.thirdElement = v as ElementId;
        this.modal = null;
        break;
      case 'item':
        this.modal = this.itemModal(Number(v));
        break;
      case 'equip': {
        const idx = s.inventory.findIndex((x) => x.id === Number(v));
        if (idx >= 0) {
          const it = s.inventory.splice(idx, 1)[0];
          const old = s.equipped[it.slot];
          if (old) s.inventory.push(old);
          s.equipped[it.slot] = it;
        }
        this.modal = null;
        break;
      }
      case 'unequip': {
        const sl = SLOT_IDS.find((x) => s.equipped[x]?.id === Number(v));
        if (sl) {
          s.inventory.push(s.equipped[sl]!);
          delete s.equipped[sl];
        }
        this.modal = null;
        break;
      }
      case 'upgrade': {
        const it = this.findItem(Number(v));
        if (it && it.plus < MAX_PLUS && s.gold >= upgradeCost(it)) {
          s.gold -= upgradeCost(it);
          it.plus++;
        }
        this.modal = it ? this.itemModal(it.id) : null;
        break;
      }
      case 'salvage': {
        const idx = s.inventory.findIndex((x) => x.id === Number(v));
        if (idx >= 0) s.gold += salvageValue(s.inventory.splice(idx, 1)[0]);
        this.modal = null;
        break;
      }
      case 'salvageLow': {
        const keep: Item[] = [];
        for (const it of s.inventory) {
          if (it.rarity <= 1) s.gold += salvageValue(it);
          else keep.push(it);
        }
        s.inventory = keep;
        break;
      }
      case 'autoEquip':
        this.autoEquip();
        break;
      case 'claimQ': {
        const q = s.daily.quests[Number(v)];
        if (q && q.progress >= q.target && !q.claimed) {
          q.claimed = true;
          s.gold += questGold(q);
        }
        break;
      }
      case 'claimDaily':
        if (this.dailyRewardReady()) {
          s.daily.rewardClaimed = true;
          s.statPoints += DAILY_REWARD.statPoints;
          s.gold += DAILY_REWARD.gold;
        }
        break;
      case 'title':
        s.title = s.title === v ? null : v;
        break;
      case 'reset':
        if (!this.confirmReset) {
          this.confirmReset = true;
          break;
        }
        clearSave();
        this.save = null;
        this.confirmReset = false;
        this.modal = null;
        this.render();
        return;
      case 'devLv':
        for (let i = 0; i < Number(v); i++) addExp(s, metaExpToNext(s.level) - s.exp);
        tryPromote(s);
        break;
      case 'devTo':
        while (s.level < Number(v)) addExp(s, metaExpToNext(s.level) - s.exp);
        tryPromote(s);
        break;
      case 'devGold':
        s.gold += 5000;
        break;
      case 'devRank':
        s.rank = GATES.length - 1;
        s.bossCleared = GATES.length - 1;
        break;
      case 'devItems':
        for (let i = 0; i < 5; i++) s.inventory.push(generateItem(s.itemSeq++, Math.max(1, s.rank + 1), Math.random, 0.5));
        break;
    }
    this.persist();
  }

  private findItem(id: number): Item | undefined {
    const s = this.save!;
    return s.inventory.find((x) => x.id === id) ?? Object.values(s.equipped).find((x) => x?.id === id);
  }

  private autoEquip(): void {
    const s = this.save!;
    for (const sl of SLOT_IDS) {
      const candidates = s.inventory.filter((x) => x.slot === sl);
      const cur = s.equipped[sl];
      const best = candidates.sort((a, b) => itemScore(b) - itemScore(a))[0];
      if (best && (!cur || itemScore(best) > itemScore(cur))) {
        s.inventory = s.inventory.filter((x) => x !== best);
        if (cur) s.inventory.push(cur);
        s.equipped[sl as SlotId] = best;
      }
    }
  }
}
