import { h } from '../util.js';

const UPDATE_TEXT = {
  idle: () => '',
  checking: () => 'Đang kiểm tra…',
  latest: () => 'Đang dùng bản mới nhất.',
  available: (s) => `Có bản ${s.latest} (chỉ tự cài được trong app đã build).`,
  downloading: (s) => `Đang tải bản ${s.latest}…${s.progress != null ? ` ${s.progress}%` : ''}`,
  extracting: (s) => `Đang giải nén bản ${s.latest}…`,
  ready: (s) => `Bản ${s.latest} đã tải xong.`,
  error: (s) => `Lỗi cập nhật: ${s.error}`,
};

let showUpdate = null;
let updateListener = false;

function updateCard(ctx) {
  const status = h('span', { class: 'muted small' });
  const button = h('button', {}, 'Kiểm tra cập nhật');
  const title = h('span', {}, 'Phiên bản');
  const show = (s) => {
    title.textContent = `Phiên bản ${s.current}`;
    status.textContent = (UPDATE_TEXT[s.state] || UPDATE_TEXT.idle)(s);
    button.textContent = s.state === 'ready' ? 'Khởi động lại để cập nhật' : 'Kiểm tra cập nhật';
    button.disabled = s.state === 'checking' || s.state === 'downloading' || s.state === 'extracting';
  };
  button.onclick = async () => {
    const s = await ctx.api.getUpdateStatus();
    if (s.state === 'ready') ctx.api.installUpdate();
    else show(await ctx.api.checkUpdate());
  };
  ctx.api.getUpdateStatus().then(show);
  if (!updateListener) {
    updateListener = true;
    ctx.api.onUpdateStatus((s) => showUpdate && showUpdate(s));
  }
  showUpdate = show;
  return h('section', { class: 'card' },
    h('h3', {}, 'Cập nhật'),
    h('div', { class: 'field' }, title, button),
    status,
    h('p', { class: 'muted small' }, 'App tự kiểm tra bản mới khi mở và mỗi 6 giờ, tải về sẵn rồi hỏi bạn khởi động lại (cũng có trong menu TFT trên thanh menu).'),
  );
}

export function renderSettings(ctx) {
  const s = ctx.settings;
  const set = (patch) => ctx.api.setSettings(patch);
  const shortcut = h('input', { type: 'text', value: s.overlayShortcut || '' });
  const fetched = ctx.data && ctx.data.fetchedAt ? new Date(ctx.data.fetchedAt).toLocaleString('vi-VN') : '—';

  return h('div', { class: 'stack settings' },
    h('section', { class: 'card' },
      h('h3', {}, 'Dữ liệu game'),
      h('label', { class: 'field' }, h('span', {}, 'Ngôn ngữ dữ liệu'),
        h('select', { onchange: (e) => set({ lang: e.target.value }) },
          [['vi_vn', 'Tiếng Việt'], ['en_us', 'English']].map(([v, l]) => h('option', { value: v, selected: s.lang === v }, l)))),
      h('div', { class: 'field' }, h('span', {}, `Cập nhật lần cuối: ${fetched}${ctx.data && ctx.data.stale ? ' (đang dùng bản lưu tạm)' : ''}`),
        h('button', { onclick: () => ctx.reloadData(true) }, 'Tải lại dữ liệu')),
      h('p', { class: 'muted small' }, 'Dữ liệu tướng, tộc/hệ, trang bị và lõi lấy từ Community Dragon và tự cập nhật mỗi 12 giờ.'),
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Cửa sổ nổi'),
      h('label', { class: 'field' }, h('span', {}, 'Tự hiện khi vào trận TFT'),
        h('input', { type: 'checkbox', checked: s.autoShowOverlay, onchange: (e) => set({ autoShowOverlay: e.target.checked }) })),
      h('label', { class: 'field' }, h('span', {}, `Độ đậm (${Math.round(s.overlayOpacity * 100)}%)`),
        h('input', { type: 'range', min: 0.4, max: 1, step: 0.02, value: s.overlayOpacity, onchange: (e) => set({ overlayOpacity: Number(e.target.value) }) })),
      h('div', { class: 'field' }, h('span', {}, 'Phím tắt bật/tắt'), shortcut,
        h('button', { onclick: () => set({ overlayShortcut: shortcut.value.trim() }) }, 'Lưu')),
      h('p', { class: 'muted small' }, 'Ví dụ: CommandOrControl+Shift+Y, Alt+Shift+T. Cửa sổ nổi hiện được cả khi game đang toàn màn hình.'),
    ),
    updateCard(ctx),
    h('section', { class: 'card' },
      h('h3', {}, 'Giới thiệu'),
      h('p', { class: 'small' }, 'TFT Companion chỉ đọc dữ liệu từ Riot Client/League Client trên máy và không can thiệp vào game. Với app TFT riêng, lịch sử đấu được tải từ MetaTFT theo Riot ID của bạn. Dữ liệu tra cứu lấy từ Community Dragon và MetaTFT (cho mùa mới).'),
      h('p', { class: 'muted small' }, 'TFT Companion isn\'t endorsed by Riot Games and doesn\'t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties.'),
    ),
  );
}
