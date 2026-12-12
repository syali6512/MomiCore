import React from 'react';

interface WatermarkOverlayProps {
  variant?: 'media' | 'banner' | 'video' | 'compact';
  className?: string;
}

/**
 * Clean viewing experience: no bright watermark overlay while watching/viewing.
 * Soft, light, low-opacity MomiCore watermarking is applied only on offline save / download.
 */
export const MomiWatermarkOverlay: React.FC<WatermarkOverlayProps> = () => {
  return null;
};
