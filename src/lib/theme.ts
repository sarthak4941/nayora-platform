export type ThemeId = "cream" | "light" | "dark";

export type LanguageCode = "en" | "hi";

export const THEME_STORAGE_KEY = "nayora_theme_v2";
export const THEME_COOKIE_NAME = "nayora_theme_v2";
export const DEFAULT_THEME: ThemeId = "cream";

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  shortLabel: string;
  description: string;
  previewBg: string;
  previewSurface: string;
  previewText: string;
  previewAccent: string;
  previewSecondary: string;
}

export const THEME_OPTIONS: ThemeMeta[] = [
  {
    id: "cream",
    name: "Warm Ivory (Signature)",
    shortLabel: "Ivory",
    description:
      "Warm ivory canvas (#F3F0E7), crème surfaces, deep graphite ink, muted teal interactions, and soft architectural brass.",
    previewBg: "#F3F0E7",
    previewSurface: "#FAF9F5",
    previewText: "#202A32",
    previewAccent: "#56877D",
    previewSecondary: "#D8B66A",
  },
  {
    id: "light",
    name: "Light Neutral",
    shortLabel: "Light",
    description:
      "Clean mineral neutral canvas, crisp alabaster surfaces, graphite typography, refined teal actions, and hairline dividers.",
    previewBg: "#F7F6F2",
    previewSurface: "#FFFFFF",
    previewText: "#1E272E",
    previewAccent: "#4E7D73",
    previewSecondary: "#C5A052",
  },
  {
    id: "dark",
    name: "Dark Graphite",
    shortLabel: "Dark",
    description:
      "Deep graphite and midnight slate layers, warm ivory typography, muted mineral teal actions, and brushed brass highlights.",
    previewBg: "#121A24",
    previewSurface: "#192330",
    previewText: "#F3F0E7",
    previewAccent: "#649C90",
    previewSecondary: "#D8B66A",
  },
];

export function parseThemeId(value: string | null | undefined): ThemeId {
  if (value === "light" || value === "cream" || value === "dark") {
    return value;
  }
  return DEFAULT_THEME;
}

export function getThemeMeta(id: ThemeId): ThemeMeta {
  return THEME_OPTIONS.find((t) => t.id === id) ?? THEME_OPTIONS[0];
}
