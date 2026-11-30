// UdonSharp の再生スクリプト
import { state, getEffectiveRadius } from '../config.js';

export function buildUdonSharpExport() {
  const R = getEffectiveRadius();
  return `using UdonSharp;
using UnityEngine;
using VRC.SDKBase;

/// <summary>
/// 1つの explosionRadius から外殻ドーム・中心の閃光・地面との交わりの線・
/// Physics.OverlapSphere 実判定を一括同期する UdonSharp コンポーネント。
/// 煙・ギザギザ多面体なしのシンプルな完全4x4 Bayerディザ 3フェーズ制御。
/// </summary>
[UdonBehaviourSyncMode(BehaviourSyncMode.NoVariableSync)]
public class ReadableExplosionVFX : UdonSharpBehaviour {
    [Header("タイミング・範囲 (Magic Explosion & VFX Studio 書き出し値)")]
    [SerializeField] float explosionRadius = ${R.toFixed(2)}f;
    [SerializeField] float expandDuration = ${state.expandDuration.toFixed(2)}f;
    [SerializeField] float holdDuration = ${state.holdDuration.toFixed(2)}f;
    [SerializeField] float dissolveDuration = ${state.dissolveDuration.toFixed(2)}f;

    [SerializeField, Range(0f, 1f)] float centerGlow = ${state.centerGlow.toFixed(2)}f;

    [Header("レイヤー参照 (すべて 4x4 Bayer Cutout マテリアル)")]
    [SerializeField] MeshRenderer blastShellRenderer;
    [SerializeField] MeshRenderer rayRenderer;
    [SerializeField] MeshRenderer sparkRenderer;
    [SerializeField] MeshRenderer groundRayRenderer;
    [SerializeField] LayerMask groundLayerMask = ~0;
    [SerializeField] LayerMask damageTargetMask = ~0;

    MaterialPropertyBlock _shellProps;
    MaterialPropertyBlock _flashProps;
    bool _playing;
    float _elapsed;
    float _groundY;

    static readonly int PropDissolve = Shader.PropertyToID("_Dissolve");
    static readonly int PropFlash = Shader.PropertyToID("_Flash");
    static readonly int PropGlow = Shader.PropertyToID("_Glow");
    static readonly int PropWidth = Shader.PropertyToID("_Width");
    static readonly int PropGroundY = Shader.PropertyToID("_GroundY");
    static readonly int PropShrink = Shader.PropertyToID("_Shrink");

    void Start() {
        _shellProps = new MaterialPropertyBlock();
        _flashProps = new MaterialPropertyBlock();
        SetVisualsActive(false);
    }

    public void Detonate(Vector3 worldCenter, float customRadius) {
        if (customRadius > 0.1f) explosionRadius = customRadius;

        transform.position = worldCenter;
        _elapsed = 0f;
        _playing = true;

        // 1. 閃光を地面より下に出さないための地面の高さ
        UpdateGroundHeight(worldCenter, explosionRadius);

        // 2. 外殻半径と完全一致する3D球判定
        Collider[] hits = Physics.OverlapSphere(worldCenter, explosionRadius, damageTargetMask);
        for (int i = 0; i < hits.Length; i++) {
            if (hits[i] == null) continue;
            Rigidbody rb = hits[i].attachedRigidbody;
            if (rb != null && !rb.isKinematic) {
                rb.AddExplosionForce(380f, worldCenter, explosionRadius, 1.1f);
            }
        }

        SetVisualsActive(true);
        ApplyState(0.05f, 0f, 1f);
    }

    void UpdateGroundHeight(Vector3 center, float radius) {
        _groundY = -100000f;
        RaycastHit hit;
        if (Physics.Raycast(center + Vector3.up * 0.05f, Vector3.down, out hit, radius + 0.1f, groundLayerMask)) {
            _groundY = hit.point.y;
        }
    }

    void Update() {
        if (!_playing) return;

        _elapsed += Time.deltaTime;
        float shellEnd = expandDuration + holdDuration + dissolveDuration;

        if (_elapsed < expandDuration) {
            float p = _elapsed / Mathf.Max(0.001f, expandDuration);
            float u = 1f - p;
            float easeOutQuart = 1f - u * u * u * u;
            float over = Mathf.Sin(Mathf.Pow(p, 0.72f) * Mathf.PI) * 0.022f * Mathf.Min(1f, p * 2.5f);
            ApplyState(explosionRadius * Mathf.Max(0.05f, easeOutQuart + over), 0f, Mathf.Pow(1f - p, 1.6f));
        } else if (_elapsed < expandDuration + holdDuration) {
            float hp = (_elapsed - expandDuration) / Mathf.Max(0.001f, holdDuration);
            float pulse = 1f + Mathf.Sin(hp * Mathf.PI * 2f) * 0.01f;
            ApplyState(explosionRadius * pulse, 0f, 0.05f * (1f - hp));
        } else if (_elapsed < shellEnd) {
            float dp = Mathf.Clamp01((_elapsed - expandDuration - holdDuration) / Mathf.Max(0.001f, dissolveDuration));
            ApplyState(explosionRadius * (1f + dp * 0.02f), dp, 0f);
        } else {
            _playing = false;
            SetVisualsActive(false);
        }
    }

    // 起爆の閃光: 長い筋と火花はキビキビ飛び出し、細く短くなって消える。中央の光は起爆直後だけ
    void ApplyFlash() {
        float glow = 1f - Mathf.Clamp01((_elapsed - expandDuration * 0.5f) / Mathf.Max(0.001f, expandDuration * 0.5f + holdDuration * 0.5f));
        if (blastShellRenderer != null) {
            blastShellRenderer.GetPropertyBlock(_shellProps);
            _shellProps.SetFloat(PropGlow, glow * centerGlow);
            blastShellRenderer.SetPropertyBlock(_shellProps);
        }

        // 筋と火花は同時に出て同時に消える。飛び出したあとも少し進みながら、細く短くなって消える
        float grow = Mathf.Max(0.2f, expandDuration * 0.8f);
        float duration = Mathf.Max(grow + 0.35f, expandDuration + holdDuration * 0.55f);
        float p = Mathf.Clamp01(_elapsed / duration);
        float g = Mathf.Clamp01(_elapsed / grow);
        float reach = 0.4f + 0.52f * g * (1.4f - 0.4f * g) + 0.18f * p;
        float thinStart = grow * 0.6f;
        float width = 1f - 0.65f * Mathf.Clamp01((_elapsed - thinStart) / (duration - thinStart));
        float shrinkStart = grow + 0.08f;
        float shrink = Mathf.Clamp01((_elapsed - shrinkStart) / (duration - shrinkStart));
        ApplyBurst(rayRenderer, p, reach, width, shrink, transform.position);
        ApplyBurst(sparkRenderer, p, reach * 1.5f, width, shrink, transform.position);
        ApplyBurst(groundRayRenderer, p, reach, width, shrink, transform.position);
    }

    void ApplyBurst(MeshRenderer target, float progress, float reach, float width, float shrink, Vector3 position) {
        if (target == null) return;
        bool visible = progress < 1f;
        target.gameObject.SetActive(visible);
        if (!visible) return;
        target.transform.position = position;
        target.transform.localScale = Vector3.one * (explosionRadius * reach);
        target.GetPropertyBlock(_flashProps);
        _flashProps.SetFloat(PropShrink, shrink);
        _flashProps.SetFloat(PropWidth, width);
        _flashProps.SetFloat(PropGroundY, _groundY);
        target.SetPropertyBlock(_flashProps);
    }

    void ApplyState(float curRadius, float dissolve, float flash) {
        if (blastShellRenderer != null) {
            blastShellRenderer.transform.localScale = Vector3.one * (curRadius * 2f);
            blastShellRenderer.GetPropertyBlock(_shellProps);
            _shellProps.SetFloat(PropDissolve, dissolve);
            _shellProps.SetFloat(PropFlash, flash);
            blastShellRenderer.SetPropertyBlock(_shellProps);
        }
        ApplyFlash();
    }

    void SetVisualsActive(bool active) {
        if (blastShellRenderer != null) blastShellRenderer.gameObject.SetActive(active);
        // 閃光は ApplyFlash が時間に合わせて表示する
        if (rayRenderer != null && !active) rayRenderer.gameObject.SetActive(false);
        if (sparkRenderer != null && !active) sparkRenderer.gameObject.SetActive(false);
        if (groundRayRenderer != null && !active) groundRayRenderer.gameObject.SetActive(false);
    }
}
`;
}
