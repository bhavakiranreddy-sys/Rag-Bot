import React from 'react';

interface AudioVisualizerProps {
  isActive: boolean;
  color?: string;
  count?: number;
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  isActive,
  color = 'bg-violet-500',
  count = 12
}) => {
  return (
    <div className="flex items-center justify-center gap-1 h-8 px-3 py-1 bg-white/5 border border-white/10 rounded-full backdrop-blur-md">
      {Array.from({ length: count }).map((_, i) => {
        // Varying heights and animation speeds for natural feel
        const delay = `${i * 0.1}s`;
        const height = [16, 24, 12, 28, 20, 14, 22, 10, 26, 18, 12, 20][i % 12];
        
        return (
          <div
            key={i}
            className={`w-1 rounded-full transition-all duration-300 ${color} ${
              isActive ? 'animate-pulse' : 'opacity-40'
            }`}
            style={{
              height: isActive ? `${height}px` : '4px',
              animationDuration: '0.8s',
              animationDelay: delay,
              animationIterationCount: 'infinite',
              animationTimingFunction: 'ease-in-out'
            }}
          />
        );
      })}
    </div>
  );
};
