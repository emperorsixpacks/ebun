import type { Scene, WeekFacts } from "@ebun/stocks";

/** A scene plus how long it lasts and, when there is a voice, where its audio is served from. */
export type SceneSpec = Scene & { seconds: number; audio?: string };
export interface WeekProps extends Record<string, unknown> { facts: WeekFacts; scenes: SceneSpec[]; /** Play the background beat. */ beat?: boolean }

export const FPS = 30, WIDTH = 720, HEIGHT = 1280;
export const framesOf = (scenes: SceneSpec[]) => Math.max(1, Math.round(scenes.reduce((a, s) => a + s.seconds, 0) * FPS));
