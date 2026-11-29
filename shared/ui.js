// 全ジェネレーター共通の見出し。<header class="ui-header" data-tool="..."> の中身を作る
const TOOLS = [
  ['island', '浮島', '群島・浮島ジェネレーター'],
  ['stage', 'ステージ', 'ステージジェネレーター'],
  ['grimoire', '魔導書', '魔導書ジェネレーター'],
  ['enemy', '敵', '敵ジェネレーター'],
  ['projectile', '射出', '魔法射出エフェクト'],
  ['explosion', '爆発', '爆発・魔法エフェクト']
];

for (const header of document.querySelectorAll('header[data-tool]')) {
  const current = TOOLS.find(([id]) => id === header.dataset.tool);
  const title = document.createElement('h1');
  title.textContent = current[2];
  const nav = document.createElement('nav');
  nav.className = 'ui-nav';
  nav.setAttribute('aria-label', 'ジェネレーター切り替え');
  for (const [id, label] of TOOLS) {
    const link = document.createElement('a');
    link.href = `../${id}/`;
    link.textContent = label;
    if (id === header.dataset.tool) link.setAttribute('aria-current', 'page');
    nav.append(link);
  }
  header.replaceChildren(title, nav);
}
