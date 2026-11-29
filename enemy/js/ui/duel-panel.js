// 押し合いの操作と状態表示
const $ = id => document.getElementById(id);
const DEPTH_STEP = 0.12;

export function bindDuelPanel({ onToggle, onDepth, onReset }) {
  let active = false;
  const setActive = next => {
    active = next;
    $('btnDuel').classList.toggle('active', active);
    $('btnDuel').setAttribute('aria-pressed', String(active));
    $('btnDuel').textContent = active ? '押し合いをやめる' : '押し合いを試す';
    $('duelControls').hidden = !active;
    $('duelHud').hidden = !active;
    $('viewHelp').textContent = active
      ? '左ドラッグ: 剣 ／ 右ドラッグ: 回転 ／ W・S: 前後'
      : 'ドラッグ: 回転 ／ ホイール: ズーム';
    onToggle(active);
  };
  $('btnDuel').addEventListener('click', () => setActive(!active));
  $('btnDuelReset').addEventListener('click', onReset);
  $('strength').addEventListener('input', () => { $('strengthVal').textContent = Number($('strength').value).toFixed(1); });

  // 前後は、押しているあいだ動き続けるボタンとキー
  let held = 0;
  let timer = null;
  const hold = direction => {
    held = direction;
    clearInterval(timer);
    if (!direction) return;
    // 敵は +z を向いているので、前へ出すのは -z
    onDepth(-direction * DEPTH_STEP);
    timer = setInterval(() => onDepth(-held * DEPTH_STEP), 90);
  };
  for (const [id, direction] of [['btnForward', 1], ['btnBack', -1]]) {
    $(id).addEventListener('pointerdown', e => { e.currentTarget.setPointerCapture(e.pointerId); hold(direction); });
    for (const type of ['pointerup', 'pointercancel']) $(id).addEventListener(type, () => hold(0));
  }
  const keys = { w: 1, s: -1 };
  window.addEventListener('keydown', e => {
    if (!active || e.repeat || e.target.matches('input, select')) return;
    const direction = keys[e.key.toLowerCase()];
    if (direction) hold(direction);
  });
  window.addEventListener('keyup', e => { if (keys[e.key.toLowerCase()] === held) hold(0); });
  window.addEventListener('blur', () => hold(0));

  return { strength: () => Number($('strength').value) };
}

export function showDuelState({ state, meter, offset }) {
  $('duelState').textContent = state;
  $('duelMeter').style.width = `${Math.round(meter * 100)}%`;
  $('duelOffset').textContent = `手とのずれ ${Math.round(offset * 100)}cm`;
}
