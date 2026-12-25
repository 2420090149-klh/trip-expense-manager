"use client";

import React from "react";

export function AmbientBackground() {
  return (
    <div
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      aria-hidden="true"
    >
      {/* Subtle drifting luxury aurora orbs */}
      <div
        className="aurora-orb aurora-orb-1"
      />
      <div
        className="aurora-orb aurora-orb-2"
      />
      <div
        className="aurora-orb aurora-orb-3"
      />
      {/* Ultra-fine architectural dot grid texture */}
      <div className="ambient-dot-grid" />
    </div>
  );
}
