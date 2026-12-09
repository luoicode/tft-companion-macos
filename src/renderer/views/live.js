import { h, img, rankText, rankClass, duration } from '../util.js';

function rankBlock(rank) {
  const entries = Object.entries(rank || {});
  if (!entries.length) return h('div', { class: 'muted' }, 'Chưa có rank TFT mùa này');
  return h(
    'div',
    { class: 'ranks' },
    entries.map(([, r]) =>
      h('div', { class: `rank-card ${rankClass(r)}` },
        h('div', { class: 'rank-label' }, r.label),
        h('div', { class: 'rank-value' }, rankText(r)),
        r.wins !== undefined ? h('div', { class: 'muted small' }, `${r.wins} top 1 · ${r.wins + r.losses} trận`) : null,
      ),
    ),
  );
}

const PHASE_VI = {
  None: 'Đang ở màn hình chính',
  Lobby: 'Đang ở phòng chờ',
  Matchmaking: 'Đang tìm trận…',
  ReadyCheck: 'Đã tìm thấy trận!',
  ChampSelect: 'Đang vào trận…',
  GameStart: 'Trận đấu đang bắt đầu…',
  InProgress: 'Đang trong trận',
  WaitingForStats: 'Đang chờ kết quả…',
  PreEndOfGame: 'Trận đấu kết thúc',
  EndOfGame: 'Trận đấu kết thúc',
  Reconnect: 'Cần kết nối lại trận',
};

export function renderLive(ctx) {
  const s = ctx.state || {};
  if (!s.connected) {
    return h('div', { class: 'empty' },
      h('h2', {}, 'Chưa thấy TFT'),
      h('p', {}, 'Mở app Teamfight Tactics (hoặc League of Legends) và đăng nhập. App sẽ tự kết nối, nhận diện khi bạn vào trận TFT và hiện thông tin ở đây.'),
      h('p', { class: 'muted small' }, 'Trong lúc chờ, bạn vẫn có thể tra cứu tướng, trang bị, lõi và xếp đội hình.'),
    );
  }
  const me = s.summoner || {};
  const profile = h('section', { class: 'card profile' },
    img(me.profileIconId ? `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/profile-icons/${me.profileIconId}.jpg` : null, 'avatar'),
    h('div', { class: 'grow' },
      h('div', { class: 'name' }, me.gameName || me.displayName || 'Người chơi', me.tagLine ? h('span', { class: 'muted' }, ` #${me.tagLine}`) : null),
      h('div', { class: 'muted small' }, PHASE_VI[s.phase] || s.phase, me.summonerLevel ? ` · Cấp ${me.summonerLevel}` : ''),
    ),
  );

  const parts = [profile, h('section', { class: 'card' }, h('h3', {}, 'Rank của bạn'), rankBlock(s.rank))];

  if (s.game) {
    const g = s.game;
    parts.push(
      h('section', { class: 'card ingame-card' },
        h('h3', {}, `Trận ${g.queue}`),
        h('div', { class: 'stat-row' },
          g.gameTime !== undefined ? h('div', { class: 'stat' }, h('b', {}, duration(g.gameTime)), h('span', {}, 'Thời gian')) : null,
          g.level ? h('div', { class: 'stat' }, h('b', {}, g.level), h('span', {}, 'Cấp')) : null,
          g.gold !== undefined ? h('div', { class: 'stat' }, h('b', {}, Math.round(g.gold)), h('span', {}, 'Vàng')) : null,
        ),
      ),
    );
  }

  if (s.lobby && s.lobby.length) {
    parts.push(
      h('section', { class: 'card' },
        h('h3', {}, 'Người chơi trong trận'),
        h('table', { class: 'lobby' },
          h('tbody', {},
            s.lobby.map((p) => {
              const r = p.rank && (p.rank.RANKED_TFT || Object.values(p.rank)[0]);
              return h('tr', { class: p.me ? 'me' : '' },
                h('td', {}, p.name, p.tag ? h('span', { class: 'muted' }, ` #${p.tag}`) : null),
                h('td', { class: `right ${rankClass(r)}` }, rankText(r)),
              );
            }),
          ),
        ),
      ),
    );
  } else if (!s.inGame) {
    parts.push(h('p', { class: 'muted small center' }, s.source === 'riot'
      ? 'Khi vào trận TFT, cửa sổ nổi sẽ tự hiện. App TFT riêng không cung cấp danh sách người chơi trong trận, nên mục này chỉ có khi chơi qua League of Legends.'
      : 'Khi vào trận TFT, cửa sổ nổi sẽ tự hiện và danh sách người chơi trong trận cùng rank của họ sẽ xuất hiện ở đây.'));
  }
  return h('div', { class: 'stack' }, parts);
}
