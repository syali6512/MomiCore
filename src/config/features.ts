// Centralized feature flags for MomiCore.
// Flip any flag to true/false to show or hide a section cleanly across the entire app.
export const FEATURES = {
  MARKET_ENABLED: true,
  EBOOKS_ENABLED: false,
  ANIME_ENABLED: false,
  MUSIC_ENABLED: false,
  MESSENGER_ENABLED: false,
} as const;
