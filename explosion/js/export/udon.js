// UdonSharp の再生スクリプト
import { state, getEffectiveRadius } from '../config.js';

export function buildUdonSharpExport() {
  const R = getEffectiveRadius();
  return `using UdonSharp;
using UnityEngine;
using VRC.SDKBase;

/// <summary>
/// 1つの explosionRadius から外殻ドーム・滑らかな真ん中コア炎球・極細平面地面交差リング sqrt(R^2 - h^2)・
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

    [Header("レイヤー参照 (すべて 4x4 Bayer Cutout マテリアル)")]
    [SerializeField] MeshRenderer blastShellRenderer;
    [SerializeField] MeshRenderer innerCoreRenderer;
    [SerializeField] MeshRenderer groundRingRenderer;
    [SerializeField] LayerMask groundLayerMask = ~0;
    [SerializeField] LayerMask damageTargetMask = ~0;

    MaterialPropertyBlock _shellProps;
    MaterialPropertyBlock _coreProps;
    MaterialPropertyBlock _groundProps;
    bool _playing;
    float _elapsed;
    float _groundRadius;

    static readonly int PropDissolve = Shader.PropertyToID("_Dissolve");
    static readonly int PropFlash = Shader.PropertyToID("_Flash");
    static readonly int PropFade = Shader.PropertyToID("_Fade");

    void Start() {
        _shellProps = new MaterialPropertyBlock();
        _coreProps = new MaterialPropertyBlock();
        _groundProps = new MaterialPropertyBlock();
        SetVisualsActive(false);
    }

    public void Detonate(Vector3 worldCenter, float customRadius) {
        if (customRadius > 0.1f) explosionRadius = customRadius;

        transform.position = worldCenter;
        _elapsed = 0f;
        _playing = true;

        // 1. 数学的に正確な地面交差半径 r_ground = sqrt(R^2 - h^2)
        UpdateGroundIntersectionRing(worldCenter, explosionRadius);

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
        ApplyState(0.05f, 0f, 1f, 1f);
    }

    void UpdateGroundIntersectionRing(Vector3 center, float radius) {
        _groundRadius = 0f;
        if (groundRingRenderer == null) return;

        RaycastHit hit;
        if (Physics.Raycast(center + Vector3.up * 0.05f, Vector3.down, out hit, radius + 0.1f, groundLayerMask)) {
            float h = Mathf.Max(0f, center.y - hit.point.y);
            if (h < radius) {
                _groundRadius = Mathf.Sqrt(Mathf.Max(0f, radius * radius - h * h));
                Transform gt = groundRingRenderer.transform;
                gt.position = hit.point + hit.normal * 0.025f;
                gt.rotation = Quaternion.FromToRotation(Vector3.up, hit.normal);
                gt.localScale = new Vector3(_groundRadius * 2f, 1f, _groundRadius * 2f);
                groundRingRenderer.gameObject.SetActive(true);
                return;
            }
        }
        groundRingRenderer.gameObject.SetActive(false);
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
            ApplyState(explosionRadius * Mathf.Max(0.05f, easeOutQuart + over), 0f, Mathf.Pow(1f - p, 1.6f), 1f);
        } else if (_elapsed < expandDuration + holdDuration) {
            float hp = (_elapsed - expandDuration) / Mathf.Max(0.001f, holdDuration);
            float pulse = 1f + Mathf.Sin(hp * Mathf.PI * 2f) * 0.01f;
            ApplyState(explosionRadius * pulse, 0f, 0.05f * (1f - hp), 1f);
        } else if (_elapsed < shellEnd) {
            float dp = Mathf.Clamp01((_elapsed - expandDuration - holdDuration) / Mathf.Max(0.001f, dissolveDuration));
            ApplyState(explosionRadius * (1f + dp * 0.02f), dp, 0f, Mathf.Pow(1f - dp, 1.15f));
        } else {
            _playing = false;
            SetVisualsActive(false);
        }
    }

    // 中心の火球: 外殻より遅れて現れ、行き過ぎてから縮み、揺れながら少し上り、先に消える
    void ApplyCore() {
        if (innerCoreRenderer == null) return;
        float delay = expandDuration * 0.45f;
        float end = expandDuration + holdDuration + dissolveDuration * 0.5f;
        float grow = Mathf.Min(expandDuration * 1.9f, (end - delay) * 0.6f);
        bool visible = _elapsed >= delay && _elapsed < end;
        innerCoreRenderer.gameObject.SetActive(visible);
        if (!visible) return;

        float g = Mathf.Clamp01((_elapsed - delay) / Mathf.Max(0.001f, grow));
        float settle = Mathf.Clamp01((_elapsed - delay - grow) / Mathf.Max(0.001f, end - delay - grow));
        float b = g - 1f;
        float easeOutBack = 1f + 2.70158f * b * b * b + 1.70158f * b * b;
        float size = explosionRadius * Mathf.Max(0.05f, easeOutBack * (1f - 0.45f * settle * settle));
        float squash = Mathf.Sin((_elapsed - delay) * 11f) * 0.09f * (1f - 0.6f * settle);
        float fadeStart = expandDuration + holdDuration * 0.55f;
        float fade = 1f - Mathf.Clamp01((_elapsed - fadeStart) / Mathf.Max(0.001f, end - fadeStart));

        Transform t = innerCoreRenderer.transform;
        t.position = transform.position + Vector3.up * (explosionRadius * 0.12f * settle * (2f - settle));
        t.localScale = new Vector3(size * (1f - squash * 0.5f), size * (1f + squash), size * (1f - squash * 0.5f));
        innerCoreRenderer.GetPropertyBlock(_coreProps);
        _coreProps.SetFloat(PropFade, fade);
        innerCoreRenderer.SetPropertyBlock(_coreProps);
    }

    void ApplyState(float curRadius, float dissolve, float flash, float groundFade) {
        if (blastShellRenderer != null) {
            blastShellRenderer.transform.localScale = Vector3.one * (curRadius * 2f);
            blastShellRenderer.GetPropertyBlock(_shellProps);
            _shellProps.SetFloat(PropDissolve, dissolve);
            _shellProps.SetFloat(PropFlash, flash);
            blastShellRenderer.SetPropertyBlock(_shellProps);
        }
        ApplyCore();
        if (groundRingRenderer != null && _groundRadius > 0.01f) {
            groundRingRenderer.GetPropertyBlock(_groundProps);
            _groundProps.SetFloat(PropFade, groundFade);
            groundRingRenderer.SetPropertyBlock(_groundProps);
        }
    }

    void SetVisualsActive(bool active) {
        if (blastShellRenderer != null) blastShellRenderer.gameObject.SetActive(active);
        // 中心の火球は ApplyCore が時間に合わせて表示する
        if (innerCoreRenderer != null && !active) innerCoreRenderer.gameObject.SetActive(false);
        if (groundRingRenderer != null && !active) groundRingRenderer.gameObject.SetActive(false);
    }
}
`;
}
