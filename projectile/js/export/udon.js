// UdonSharp の再生スクリプト

export function buildPlayer() {
  return `using UdonSharp;
using UnityEngine;

[UdonBehaviourSyncMode(BehaviourSyncMode.None)]
public class MagicLaunchVfxPlayer : UdonSharpBehaviour {
    [SerializeField] private GameObject muzzleVfxPrefab;
    [SerializeField] private GameObject impactReflectVfxPrefab;
    [SerializeField] private float autoDestroySeconds = 1.2f;

    public void PlayMuzzle(Vector3 position, Vector3 forward) {
        if (muzzleVfxPrefab == null) return;
        Quaternion rot = forward.sqrMagnitude > 0.0001f ? Quaternion.LookRotation(forward.normalized) : Quaternion.identity;
        GameObject fx = Instantiate(muzzleVfxPrefab, position, rot);
        Destroy(fx, autoDestroySeconds);
    }

    public void PlayReflectImpact(Vector3 hitPoint, Vector3 hitNormal, Vector3 incomingDirection) {
        if (impactReflectVfxPrefab == null) return;
        Vector3 n = hitNormal.sqrMagnitude > 0.0001f ? hitNormal.normalized : Vector3.up;
        Vector3 inDir = incomingDirection.sqrMagnitude > 0.0001f ? incomingDirection.normalized : -n;
        Vector3 reflectDir = Vector3.Reflect(inDir, n);
        if (reflectDir.sqrMagnitude < 0.0001f) reflectDir = n;

        Quaternion rot = Quaternion.LookRotation(reflectDir.normalized, n);
        GameObject fx = Instantiate(impactReflectVfxPrefab, hitPoint + n * 0.03f, rot);
        Destroy(fx, autoDestroySeconds);
    }
}
`;
}
