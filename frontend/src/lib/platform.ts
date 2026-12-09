export type TargetOS = "windows" | "darwin" | "linux";
export type TargetArch = "amd64" | "arm64";

export interface DetectedPlatform {
  os: TargetOS;
  arch: TargetArch;
  label: string;
  source: "ua-ch" | "webgl" | "ua";
}

interface NavigatorUAData {
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{
    platform?: string;
    architecture?: string;
    bitness?: string;
  }>;
}

function detectAppleSiliconViaWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl =
      (canvas.getContext("webgl") as WebGLRenderingContext | null) ||
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
    if (!gl) return false;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "");
    return /apple\s?(m\d|gpu)/i.test(renderer) && !/intel/i.test(renderer);
  } catch {
    return false;
  }
}

function formatLabel(os: TargetOS, arch: TargetArch): string {
  if (os === "windows") return arch === "arm64" ? "Windows (ARM64)" : "Windows (x64)";
  if (os === "darwin") return arch === "arm64" ? "macOS (Apple Silicon)" : "macOS (Intel)";
  return arch === "arm64" ? "Linux (ARM64)" : "Linux (x86_64)";
}

/**
 * Detects OS and CPU architecture using Chromium User-Agent Client Hints first,
 * falling back to WebGL Apple Silicon detection and navigator.platform / userAgent.
 */
export async function detectClientPlatform(): Promise<DetectedPlatform> {
  if (typeof window === "undefined") {
    return { os: "windows", arch: "amd64", label: "Windows (x64)", source: "ua" };
  }

  const nav = navigator as Navigator & { userAgentData?: NavigatorUAData };
  let os: TargetOS | null = null;
  let arch: TargetArch | null = null;
  let source: DetectedPlatform["source"] = "ua";

  if (nav.userAgentData?.getHighEntropyValues) {
    try {
      const hints = await nav.userAgentData.getHighEntropyValues(["platform", "architecture", "bitness"]);
      const p = String(hints.platform || nav.userAgentData.platform || "").toLowerCase();
      const a = String(hints.architecture || "").toLowerCase();
      if (p.includes("win")) os = "windows";
      else if (p.includes("mac")) os = "darwin";
      else if (p.includes("linux") || p.includes("cros")) os = "linux";

      if (a === "arm" || a.includes("arm64") || a.includes("aarch64")) arch = "arm64";
      else if (a === "x86" || a.includes("amd64") || a.includes("x86_64")) arch = "amd64";

      if (os || arch) source = "ua-ch";
    } catch {
      // Fallback to UA/platform inspection
    }
  }

  const ua = navigator.userAgent || "";
  const plat = (navigator.platform || "").toLowerCase();

  if (!os) {
    if (/win/i.test(plat) || /windows/i.test(ua)) os = "windows";
    else if (/mac/i.test(plat) || /macintosh|mac os x/i.test(ua)) os = "darwin";
    else if (/linux|x11/i.test(plat) || /linux/i.test(ua)) os = "linux";
    else os = "windows";
  }

  if (!arch) {
    if (/\b(arm64|aarch64)\b/i.test(ua) || /\b(arm64|aarch64)\b/i.test(plat)) {
      arch = "arm64";
    } else if (os === "darwin" && detectAppleSiliconViaWebGL()) {
      arch = "arm64";
      source = "webgl";
    } else {
      arch = "amd64";
    }
  }

  return { os, arch, label: formatLabel(os, arch), source };
}

export function expectedAgentBinary(os: TargetOS, arch: TargetArch): string {
  return `vaultkeep-${os}-${arch}${os === "windows" ? ".exe" : ""}`;
}

export function expectedResticBinary(os: TargetOS, arch: TargetArch): string {
  return `restic-${os}-${arch}${os === "windows" ? ".exe" : ""}`;
}
