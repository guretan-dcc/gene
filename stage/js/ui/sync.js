// 状態に合わせてUI表示をそろえる
import { camCtrl } from '../camera/cameraState.js';
import { view } from '../render/context.js';

export function syncVREyeUI() {
  const isVR = camCtrl.mode === 'vr';
  const btn = document.getElementById('btnVREyeCamera');
  const badge = document.getElementById('vrEyeBadge');
  if (btn) {
    btn.textContent = `VR目線 (1.6m): ${isVR ? 'ON' : 'OFF'}`;
    btn.classList.toggle('active', isVR);
  }
  if (badge) {
    badge.style.display = isVR ? 'block' : 'none';
  }
  if (view.playerMarkerGroup) {
    view.playerMarkerGroup.visible = !isVR;
  }
}
