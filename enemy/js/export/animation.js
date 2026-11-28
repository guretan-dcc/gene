// 動きを Unity の AnimationClip(.anim)と AnimatorController にする
import { HEADER, COMMON } from '../../../shared/unity-yaml.js';
import { sampleClip } from '../motion/clip.js';

export const CLIP_FILE_ID = 7400000;
export const CONTROLLER_FILE_ID = 9100000;
const FPS = 30;

const number = v => (Math.abs(v) < 1e-6 ? 0 : Number(v.toFixed(5)));
const value = v => `{${v.map((n, i) => `${'xyzw'[i]}: ${number(n)}`).join(', ')}}`;

function curve(path, times, values) {
  const slope = (i, k) => {
    const a = Math.max(0, i - 1);
    const b = Math.min(values.length - 1, i + 1);
    return times[b] > times[a] ? (values[b][k] - values[a][k]) / (times[b] - times[a]) : 0;
  };
  const weight = values[0].length === 4 ? '{x: 0.33333334, y: 0.33333334, z: 0.33333334, w: 0.33333334}'
    : '{x: 0.33333334, y: 0.33333334, z: 0.33333334}';
  const keys = values.map((v, i) => {
    const tangent = value(v.map((_, k) => slope(i, k)));
    return `      - serializedVersion: 3
        time: ${number(times[i])}
        value: ${value(v)}
        inSlope: ${tangent}
        outSlope: ${tangent}
        tangentMode: 0
        weightedMode: 0
        inWeight: ${weight}
        outWeight: ${weight}`;
  });
  return `  - curve:
      serializedVersion: 2
      m_Curve:
${keys.join('\n')}
      m_PreInfinity: 2
      m_PostInfinity: 2
      m_RotationOrder: 4
    path: ${path}`;
}

// paths: Map<部品名, ルートからのパス> / parts: Map<部品名, 部品>(反転前の座標)
export function createAnimationClip(name, clip, { body, parts, paths }) {
  const frames = Math.max(1, Math.round(clip.duration * FPS));
  const times = Array.from({ length: frames + 1 }, (_, i) => clip.duration * i / frames);
  // ループは最後のコマを最初と同じ姿勢にする
  const samples = times.map((t, i) => sampleClip(clip, clip.loop && i === frames ? 0 : t, body));

  const rotations = [...paths].map(([part, path]) => {
    let last = null;
    const values = samples.map(sample => {
      // 左右を反転した座標系なので、回転の y と z の向きが逆になる
      const [x, y, z, w] = sample.rotations.get(part) || [0, 0, 0, 1];
      let q = [x, -y, -z, w];
      // 同じ回転を表す符号のうち、直前に近い方を選ぶ(補間が遠回りしないように)
      if (last && q.reduce((sum, v, k) => sum + v * last[k], 0) < 0) q = q.map(v => -v);
      last = q;
      return q;
    });
    return curve(path, times, values);
  });
  const rest = parts.get('Hips').position;
  const positions = samples.map(({ hips }) => [-(rest[0] + hips[0]), rest[1] + hips[1], rest[2] + hips[2]]);

  return `${HEADER}--- !u!74 &${CLIP_FILE_ID}
AnimationClip:
${COMMON}
  m_Name: ${name}
  serializedVersion: 6
  m_Legacy: 0
  m_Compressed: 0
  m_UseHighQualityCurve: 1
  m_RotationCurves:
${rotations.join('\n')}
  m_CompressedRotationCurves: []
  m_EulerCurves: []
  m_PositionCurves:
${curve(paths.get('Hips'), times, positions)}
  m_ScaleCurves: []
  m_FloatCurves: []
  m_PPtrCurves: []
  m_SampleRate: ${FPS}
  m_WrapMode: 0
  m_Bounds:
    m_Center: {x: 0, y: 0, z: 0}
    m_Extent: {x: 0, y: 0, z: 0}
  m_ClipBindingConstant:
    genericBindings: []
    pptrCurveMapping: []
  m_AnimationClipSettings:
    serializedVersion: 2
    m_AdditiveReferencePoseClip: {fileID: 0}
    m_AdditiveReferencePoseTime: 0
    m_StartTime: 0
    m_StopTime: ${number(clip.duration)}
    m_OrientationOffsetY: 0
    m_Level: 0
    m_CycleOffset: 0
    m_HasAdditiveReferencePose: 0
    m_LoopTime: ${clip.loop ? 1 : 0}
    m_LoopBlend: 0
    m_LoopBlendOrientation: 0
    m_LoopBlendPositionY: 0
    m_LoopBlendPositionXZ: 0
    m_KeepOriginalOrientation: 0
    m_KeepOriginalPositionY: 1
    m_KeepOriginalPositionXZ: 0
    m_HeightFromFeet: 0
    m_Mirror: 0
  m_EditorCurves: []
  m_EulerEditorCurves: []
  m_HasGenericRootTransform: 0
  m_HasMotionFloatCurves: 0
  m_Events: []
`;
}

// 状態の切り替え条件。bool は続く状態、trigger は1回だけ再生する動き
const BOOLS = ['Walk', 'Run', 'Guard', 'Dead'];
const TRIGGERS = ['Attack', 'Block', 'Parried', 'Hit', 'DodgeBack', 'DodgeSide', 'Roar'];

// 遷移の一覧。from が null ならどの状態からでも。exit は再生し終えてから移る
function transitions() {
  const list = [{ from: null, to: 'Die', when: ['Dead'] }];
  for (const trigger of TRIGGERS) list.push({ from: null, to: trigger, when: [trigger], unless: ['Dead'], duration: 0.1 });
  // 立ち・歩き・走り・防御の間は bool に合わせて移り変わる(上にあるものほど優先)
  const moving = ['Idle', 'Walk', 'Run'];
  for (const from of moving) {
    list.push({ from, to: 'Guard', when: ['Guard'] });
    if (from !== 'Run') list.push({ from, to: 'Run', when: ['Run'] });
    if (from === 'Idle') list.push({ from, to: 'Walk', when: ['Walk'] });
    if (from === 'Walk') list.push({ from, to: 'Idle', unless: ['Walk'] });
    if (from === 'Run') list.push({ from, to: 'Idle', unless: ['Run'] });
  }
  list.push({ from: 'Guard', to: 'Idle', unless: ['Guard'] });
  // 1回の動きは終わったら戻る。受けの後は、防御を続けているなら防御へ
  list.push({ from: 'Block', to: 'Guard', when: ['Guard'], exit: true });
  for (const from of TRIGGERS) list.push({ from, to: 'Idle', exit: true });
  list.push({ from: 'Die', to: 'Idle', unless: ['Dead'] });
  return list;
}

export function createAnimatorController(name, clipGuids) {
  const names = Object.keys(clipGuids);
  const stateId = stateName => 110200001 + names.indexOf(stateName);
  const links = transitions().map((link, i) => ({ ...link, id: 110100001 + i }));
  const MACHINE = 110700000;

  // m_ConditionMode: 1 = true(trigger を含む)、2 = false
  const transition = ({ id, to, when = [], unless = [], exit = false, duration = 0.15 }) => {
    const conditions = [...when.map(p => [p, 1]), ...unless.map(p => [p, 2])];
    return `--- !u!1101 &${id}
AnimatorStateTransition:
${COMMON}
  m_Name: 
  m_Conditions:${conditions.length ? conditions.map(([parameterName, mode]) => `
  - m_ConditionMode: ${mode}
    m_ConditionEvent: ${parameterName}
    m_EventTreshold: 0`).join('') : ' []'}
  m_DstStateMachine: {fileID: 0}
  m_DstState: {fileID: ${stateId(to)}}
  m_Solo: 0
  m_Mute: 0
  m_IsExit: 0
  serializedVersion: 3
  m_TransitionDuration: ${duration}
  m_TransitionOffset: 0
  m_ExitTime: ${exit ? 0.95 : 0}
  m_HasExitTime: ${exit ? 1 : 0}
  m_HasFixedDuration: 1
  m_InterruptionSource: 0
  m_OrderedInterruption: 1
  m_CanTransitionToSelf: 0`;
  };
  const from = stateName => links.filter(link => link.from === stateName).map(link => link.id);

  const state = stateName => `--- !u!1102 &${stateId(stateName)}
AnimatorState:
${COMMON}
  serializedVersion: 6
  m_Name: ${stateName}
  m_Speed: 1
  m_CycleOffset: 0
  m_Transitions:${from(stateName).map(id => `\n  - {fileID: ${id}}`).join('') || ' []'}
  m_StateMachineBehaviours: []
  m_Position: {x: 50, y: 50, z: 0}
  m_IKOnFeet: 0
  m_WriteDefaultValues: 1
  m_Mirror: 0
  m_SpeedParameterActive: 0
  m_MirrorParameterActive: 0
  m_CycleOffsetParameterActive: 0
  m_TimeParameterActive: 0
  m_Motion: {fileID: ${CLIP_FILE_ID}, guid: ${clipGuids[stateName]}, type: 2}
  m_Tag: 
  m_SpeedParameter: 
  m_MirrorParameter: 
  m_CycleOffsetParameter: 
  m_TimeParameter: `;

  const parameter = (paramName, type) => `  - m_Name: ${paramName}
    m_Type: ${type}
    m_DefaultFloat: 0
    m_DefaultInt: 0
    m_DefaultBool: 0
    m_Controller: {fileID: ${CONTROLLER_FILE_ID}}`;

  const children = names.map((stateName, i) => `  - serializedVersion: 1
    m_State: {fileID: ${stateId(stateName)}}
    m_Position: {x: ${300 + 250 * Math.floor(i / 6)}, y: ${(i % 6) * 90}, z: 0}`);

  return `${HEADER}--- !u!91 &${CONTROLLER_FILE_ID}
AnimatorController:
${COMMON}
  m_Name: ${name}
  serializedVersion: 5
  m_AnimatorParameters:
${[...BOOLS.map(p => parameter(p, 4)), ...TRIGGERS.map(p => parameter(p, 9))].join('\n')}
  m_AnimatorLayers:
  - serializedVersion: 5
    m_Name: Base Layer
    m_StateMachine: {fileID: ${MACHINE}}
    m_Mask: {fileID: 0}
    m_Motions: []
    m_Behaviours: []
    m_BlendingMode: 0
    m_SyncedLayerIndex: -1
    m_DefaultWeight: 0
    m_IKPass: 0
    m_SyncedLayerAffectsTiming: 0
    m_Controller: {fileID: ${CONTROLLER_FILE_ID}}
--- !u!1107 &${MACHINE}
AnimatorStateMachine:
${COMMON}
  serializedVersion: 6
  m_Name: Base Layer
  m_ChildStates:
${children.join('\n')}
  m_ChildStateMachines: []
  m_AnyStateTransitions:${from(null).map(id => `\n  - {fileID: ${id}}`).join('')}
  m_EntryTransitions: []
  m_StateMachineTransitions: {}
  m_StateMachineBehaviours: []
  m_AnyStatePosition: {x: 50, y: 20, z: 0}
  m_EntryPosition: {x: 50, y: 120, z: 0}
  m_ExitPosition: {x: 800, y: 120, z: 0}
  m_ParentStateMachinePosition: {x: 800, y: 20, z: 0}
  m_DefaultState: {fileID: ${stateId('Idle')}}
${names.map(state).join('\n')}
${links.map(transition).join('\n')}
`;
}
