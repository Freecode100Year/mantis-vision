// Every user-adjustable parameter of the vision pipeline, with defaults.
// The shader reads these as uniforms (see gl/Renderer.ts).

export type VisionMode = "multispectral" | "polarization" | "compound" | "hyper";

export type SpectralStyle = "ir" | "uv" | "false";
export type PolarView = "filter" | "aop";
export type CompoundLayout = "honeycomb" | "windows" | "radial";

export interface Settings {
  mode: VisionMode;
  // shared image controls
  intensity: number; // 0..1  blend of effect over the plain image
  brightness: number; // -0.5..0.5
  contrast: number; // 0.5..2
  saturation: number; // 0..2
  gainR: number; // 0..2  channel gains
  gainG: number;
  gainB: number;
  // A: multispectral (simulated)
  spectral: SpectralStyle;
  // B: polarization (simulated)
  polarAngle: 0 | 45 | 90 | 135;
  polarView: PolarView;
  glare: number; // 0..1 reflective-area enhancement
  // C: compound eye
  hexDensity: number; // ommatidia across the short side, 8..80
  hexSize: number; // 0.5..1 lens fill (1 = touching)
  layout: CompoundLayout;
  midband: boolean; // the mantis shrimp's six-row midband
  dynamic: boolean; // animated (breathing) ommatidia
  // D: hypervision
  edges: number; // 0..1
  texture: number; // 0..1
  motion: number; // 0..1
  hdr: number; // 0..1
  // compare (original | processed)
  compare: boolean;
  split: number; // 0..1 divider position
  // performance
  lowPower: boolean;
}

export const DEFAULTS: Settings = {
  mode: "multispectral",
  intensity: 1,
  brightness: 0,
  contrast: 1,
  saturation: 1,
  gainR: 1,
  gainG: 1,
  gainB: 1,
  spectral: "false",
  polarAngle: 0,
  polarView: "filter",
  glare: 0.6,
  hexDensity: 28,
  hexSize: 0.92,
  layout: "honeycomb",
  midband: true,
  dynamic: true,
  edges: 0.7,
  texture: 0.5,
  motion: 0.8,
  hdr: 0.6,
  compare: false,
  split: 0.5,
  lowPower: false,
};

export const MODE_INFO: Record<VisionMode, { code: string; en: string; zh: string; note: string }> = {
  multispectral: {
    code: "A",
    en: "MULTISPECTRAL",
    zh: "多光谱",
    note: "算法模拟：由普通 RGB 推算的伪波段与伪彩色，并非真实紫外 / 红外测量。",
  },
  polarization: {
    code: "B",
    en: "POLARIZATION",
    zh: "偏振",
    note: "算法模拟：由亮度梯度与反光推算的偏振纹理，手机摄像头不能测量真实偏振光。",
  },
  compound: {
    code: "C",
    en: "COMPOUND EYE",
    zh: "复眼",
    note: "结构模拟：六边形小眼阵列与中带重采样，展示复眼的空间采样方式。",
  },
  hyper: {
    code: "D",
    en: "HYPERVISION",
    zh: "超视觉",
    note: "计算增强：边缘、纹理、运动与高动态范围的多通道融合，全部由算法计算。",
  },
};

export const SPECTRAL_INFO: Record<SpectralStyle, string> = {
  ir: "红外风格（植被反射模拟）",
  uv: "紫外风格（短波强调模拟）",
  false: "多光谱伪彩色",
};

/** Keeps only known keys with values of the right type, inside their ranges. */
export function sanitize(input: unknown): Settings {
  const s: Settings = { ...DEFAULTS };
  if (!input || typeof input !== "object") return s;
  const o = input as Record<string, unknown>;
  const num = (k: keyof Settings, lo: number, hi: number) => {
    const v = o[k];
    if (typeof v === "number" && Number.isFinite(v)) (s as unknown as Record<string, unknown>)[k] = Math.min(hi, Math.max(lo, v));
  };
  const pick = <T extends string>(k: keyof Settings, allowed: readonly T[]) => {
    const v = o[k];
    if (typeof v === "string" && (allowed as readonly string[]).includes(v)) (s as unknown as Record<string, unknown>)[k] = v;
  };
  const bool = (k: keyof Settings) => {
    if (typeof o[k] === "boolean") (s as unknown as Record<string, unknown>)[k] = o[k];
  };
  pick("mode", ["multispectral", "polarization", "compound", "hyper"] as const);
  num("intensity", 0, 1);
  num("brightness", -0.5, 0.5);
  num("contrast", 0.5, 2);
  num("saturation", 0, 2);
  num("gainR", 0, 2);
  num("gainG", 0, 2);
  num("gainB", 0, 2);
  pick("spectral", ["ir", "uv", "false"] as const);
  if ([0, 45, 90, 135].includes(o.polarAngle as number)) s.polarAngle = o.polarAngle as Settings["polarAngle"];
  pick("polarView", ["filter", "aop"] as const);
  num("glare", 0, 1);
  num("hexDensity", 8, 80);
  num("hexSize", 0.5, 1);
  pick("layout", ["honeycomb", "windows", "radial"] as const);
  bool("midband");
  bool("dynamic");
  num("edges", 0, 1);
  num("texture", 0, 1);
  num("motion", 0, 1);
  num("hdr", 0, 1);
  bool("compare");
  num("split", 0.05, 0.95);
  bool("lowPower");
  return s;
}

const KEY = "mantis-vision:settings:v1";

export function loadSettings(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): Settings {
  try {
    return sanitize(JSON.parse(storage?.getItem(KEY) ?? "null"));
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: Settings, storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode or full storage: settings just are not remembered */
  }
}

/** Resets image and mode parameters, keeping the chosen mode and performance setting. */
export function resetSettings(s: Settings): Settings {
  return { ...DEFAULTS, mode: s.mode, lowPower: s.lowPower };
}
