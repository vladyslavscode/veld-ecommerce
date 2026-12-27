/**
 * Chromium draws WebGL on the CPU. For machines without a graphics card, such
 * as CI runners; current Chromium no longer falls back to this by itself.
 */
export const SOFTWARE_WEBGL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
