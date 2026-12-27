// Centralized feature flags for MomiCore.
// Flip any flag to true/false to show or hide a section cleanly across the entire app.
export const FEATURES = {
  MARKET_ENABLED: true,
  MOMISPHERE_ENABLED: true,
  EBOOKS_ENABLED: true,
  ANIME_ENABLED: false,
  MUSIC_ENABLED: true,
  MESSENGER_ENABLED: true,
} as const;
