// UdonSharp の再生スクリプト
import { state, getEffectiveRadius } from '../config.js';

export function buildUdonSharpExport() {
  const R = getEffectiveRadius();
  return `using UdonSharp;
using UnityEngine;
using VRC.SDKBase;

/// <summary>
/// 1つの explosionRadius から外殻ドーム・中心の閃光・極細平面地面交差リング sqrt(R^2 - h^2)・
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
    [SerializeField] MeshRenderer groundRingRenderer;
    [SerializeField] LayerMask groundLayerMask = ~0;
    [SerializeField] LayerMask damageTargetMask = ~0;

    MaterialPropertyBlock _shellProps;
    MaterialPropertyBlock _flashProps;
    MaterialPropertyBlock _groundProps;
    bool _playing;
    float _elapsed;
    float _groundRadius;
    float _groundY;

    static readonly int PropDissolve = Shader.PropertyToID("_Dissolve");
    static readonly int PropFlash = Shader.PropertyToID("_Flash");
    static readonly int PropGlow = Shader.PropertyToID("_Glow");
    static readonly int PropGroundY = Shader.PropertyToID("_GroundY");
    static readonly int PropFade = Shader.PropertyToID("_Fade");

    void Start() {
        _shellProps = new MaterialPropertyBlock();
        _flashProps = new MaterialPropertyBlock();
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
        _groundY = -100000f;

        RaycastHit hit;
        if (Physics.Raycast(center + Vector3.up * 0.05f, Vector3.down, out hit, radius + 0.1f, groundLayerMask)) {
            _groundY = hit.point.y;
            float h = Mathf.Max(0f, center.y - hit.point.y);
            if (h < radius) {
                _groundRadius = Mathf.Sqrt(Mathf.Max(0f, radius * radius - h * h));
                if (groundRingRenderer == null) return;
                Transform gt = groundRingRenderer.transform;
                gt.position = hit.point + hit.normal * 0.025f;
                gt.rotation = Quaternion.FromToRotation(Vector3.up, hit.normal);
                gt.localScale = new Vector3(_groundRadius * 2f, 1f, _groundRadius * 2f);
                groundRingRenderer.gameObject.SetActive(true);
                return;
            }
        }
        if (groundRingRenderer != null) groundRingRenderer.gameObject.SetActive(false);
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

    // 起爆の閃光: 長い筋と火花は外へ飛び出して薄く消える。中央の光は起爆直後だけ
    void ApplyFlash() {
        float glow = 1f - Mathf.Clamp01((_elapsed - expandDuration * 0.5f) / Mathf.Max(0.001f, expandDuration * 0.5f + holdDuration * 0.5f));
        if (blastShellRenderer != null) {
            blastShellRenderer.GetPropertyBlock(_shellProps);
            _shellProps.SetFloat(PropGlow, glow * centerGlow);
            blastShellRenderer.SetPropertyBlock(_shellProps);
        }

        float rayP = Mathf.Clamp01(_elapsed / Mathf.Max(0.45f, expandDuration * 2f));
        float u = 1f - Mathf.Clamp01(rayP / 0.25f);
        float rayReach = (1f - 0.55f * u * u * u) * (1f + 0.12f * rayP);
        float rayFade = Mathf.Pow(1f - Mathf.Clamp01((rayP - 0.15f) / 0.85f), 1.3f);
        ApplyBurst(rayRenderer, rayP, rayReach, rayFade, transform.position);
        if (_groundRadius > 0.01f) {
            Vector3 onGround = new Vector3(transform.position.x, _groundY + 0.06f, transform.position.z);
            ApplyBurst(groundRayRenderer, rayP, rayReach, rayFade, onGround);
        }

        float p = Mathf.Clamp01(_elapsed / Mathf.Max(0.6f, expandDuration + holdDuration));
        float v = 1f - p;
        float sparkFade = Mathf.Pow(1f - Mathf.Clamp01((p - 0.2f) / 0.8f), 1.3f);
        ApplyBurst(sparkRenderer, p, 0.35f + 1.25f * (1f - v * v * v), sparkFade, transform.position);
    }

    void ApplyBurst(MeshRenderer target, float progress, float reach, float fade, Vector3 position) {
        if (target == null) return;
        bool visible = progress < 1f;
        target.gameObject.SetActive(visible);
        if (!visible) return;
        target.transform.position = position;
        target.transform.localScale = Vector3.one * (explosionRadius * reach);
        target.GetPropertyBlock(_flashProps);
        _flashProps.SetFloat(PropFade, fade);
        _flashProps.SetFloat(PropGroundY, _groundY);
        target.SetPropertyBlock(_flashProps);
    }

    void ApplyState(float curRadius, float dissolve, float flash, float groundFade) {
        if (blastShellRenderer != null) {
            blastShellRenderer.transform.localScale = Vector3.one * (curRadius * 2f);
            blastShellRenderer.GetPropertyBlock(_shellProps);
            _shellProps.SetFloat(PropDissolve, dissolve);
            _shellProps.SetFloat(PropFlash, flash);
            blastShellRenderer.SetPropertyBlock(_shellProps);
        }
        ApplyFlash();
        if (groundRingRenderer != null && _groundRadius > 0.01f) {
            groundRingRenderer.GetPropertyBlock(_groundProps);
            _groundProps.SetFloat(PropFade, groundFade);
            groundRingRenderer.SetPropertyBlock(_groundProps);
        }
    }

    void SetVisualsActive(bool active) {
        if (blastShellRenderer != null) blastShellRenderer.gameObject.SetActive(active);
        // 閃光は ApplyFlash が時間に合わせて表示する
        if (rayRenderer != null && !active) rayRenderer.gameObject.SetActive(false);
        if (sparkRenderer != null && !active) sparkRenderer.gameObject.SetActive(false);
        if (groundRayRenderer != null && !active) groundRayRenderer.gameObject.SetActive(false);
        if (groundRingRenderer != null && !active) groundRingRenderer.gameObject.SetActive(false);
    }
}
`;
}
