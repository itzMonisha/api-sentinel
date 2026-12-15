import React, { useState } from 'react';
import { Calendar, BarChart2 } from 'lucide-react';

export interface TrendDataPoint {
  timestamp: string; // ISO date string or formatted label
  value: number; // e.g. latencyMs or failureRate%
  secondaryValue?: number;
  label?: string;
}

interface TrendChartProps {
  title: string;
  subtitle?: string;
  unit?: string;
  data: TrendDataPoint[];
  color?: 'cyan' | 'emerald' | 'rose' | 'amber';
  height?: number;
  showDateFilter?: boolean;
  selectedRange?: '24h' | '7d' | '30d';
  onRangeChange?: (range: '24h' | '7d' | '30d') => void;
  emptyMessage?: string;
}

export const TrendChart: React.FC<TrendChartProps> = ({
  title,
  subtitle,
  unit = 'ms',
  data,
  color = 'cyan',
  height = 160,
  showDateFilter = true,
  selectedRange = '24h',
  onRangeChange,
  emptyMessage = 'No historical telemetry recorded for selected window.',
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  // Professional enterprise color palette
  const colorStyles = {
    cyan: {
      stroke: '#2563eb', // Enterprise blue
      gradientStart: 'rgba(37, 99, 235, 0.16)',
      gradientEnd: 'rgba(37, 99, 235, 0.01)',
      point: '#2563eb',
      pointBorder: '#ffffff',
      badge: 'bg-blue-50 text-blue-700 border-blue-200',
    },
    emerald: {
      stroke: '#16a34a',
      gradientStart: 'rgba(22, 163, 74, 0.16)',
      gradientEnd: 'rgba(22, 163, 74, 0.01)',
      point: '#16a34a',
      pointBorder: '#ffffff',
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    rose: {
      stroke: '#dc2626',
      gradientStart: 'rgba(220, 38, 38, 0.16)',
      gradientEnd: 'rgba(220, 38, 38, 0.01)',
      point: '#dc2626',
      pointBorder: '#ffffff',
      badge: 'bg-rose-50 text-rose-700 border-rose-200',
    },
    amber: {
      stroke: '#d97706',
      gradientStart: 'rgba(217, 119, 6, 0.16)',
      gradientEnd: 'rgba(217, 119, 6, 0.01)',
      point: '#d97706',
      pointBorder: '#ffffff',
      badge: 'bg-amber-50 text-amber-700 border-amber-200',
    },
  }[color];

  if (!data || data.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          {showDateFilter && onRangeChange && (
            <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-md p-0.5 text-xs font-mono self-start sm:self-auto">
              {(['24h', '7d', '30d'] as const).map(r => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRangeChange(r)}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    selectedRange === r
                      ? 'bg-white text-slate-900 font-semibold shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {r.toUpperCase()}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="h-36 flex flex-col items-center justify-center text-xs text-slate-500 font-mono border border-dashed border-slate-200 rounded-lg bg-slate-50/60 p-4 text-center">
          <BarChart2 className="w-5 h-5 text-slate-400 mb-1.5" />
          <span>{emptyMessage}</span>
        </div>
      </div>
    );
  }

  const values = data.map(d => d.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const avgVal = Math.round(values.reduce((a, b) => a + b, 0) / values.length);

  // Sorted for P95 calculation
  const sorted = [...values].sort((a, b) => a - b);
  const p95Val = sorted[Math.floor(sorted.length * 0.95)] ?? maxVal;

  const yRange = maxVal === minVal ? (maxVal === 0 ? 10 : maxVal * 0.5) : (maxVal - minVal);
  const svgPadding = 24;
  const svgWidth = 600;
  const svgHeight = height;

  const getX = (idx: number) => {
    if (data.length <= 1) return svgWidth / 2;
    return svgPadding + (idx / (data.length - 1)) * (svgWidth - svgPadding * 2);
  };

  const getY = (val: number) => {
    if (yRange === 0) return svgHeight / 2;
    const normalized = (val - minVal) / yRange;
    return (svgHeight - svgPadding) - normalized * (svgHeight - svgPadding * 2);
  };

  const points = data.map((d, i) => `${getX(i)},${getY(d.value)}`).join(' ');
  const areaPoints = `${getX(0)},${svgHeight} ${points} ${getX(data.length - 1)},${svgHeight}`;

  const hoveredData = hoveredIndex !== null ? data[hoveredIndex] : null;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm relative">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            <span className={`text-[11px] font-mono px-2 py-0.5 rounded border font-medium ${colorStyles.badge}`}>
              Avg: {avgVal} {unit} · P95: {p95Val} {unit}
            </span>
          </div>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>

        {showDateFilter && onRangeChange && (
          <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-md p-0.5 text-xs font-mono self-start sm:self-auto">
            <Calendar className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-0.5" />
            {(['24h', '7d', '30d'] as const).map(r => (
              <button
                key={r}
                type="button"
                onClick={() => onRangeChange(r)}
                className={`px-2 py-0.5 rounded transition-colors ${
                  selectedRange === r
                    ? 'bg-white text-slate-900 font-semibold shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {r.toUpperCase()}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* SVG Canvas */}
      <div className="relative w-full overflow-hidden select-none">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full overflow-visible"
          style={{ height: `${height}px` }}
        >
          <defs>
            <linearGradient id={`grad-${color}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={colorStyles.gradientStart} />
              <stop offset="100%" stopColor={colorStyles.gradientEnd} />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          <line
            x1={svgPadding}
            y1={getY(maxVal)}
            x2={svgWidth - svgPadding}
            y2={getY(maxVal)}
            stroke="#e2e8f0"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          <line
            x1={svgPadding}
            y1={getY((maxVal + minVal) / 2)}
            x2={svgWidth - svgPadding}
            y2={getY((maxVal + minVal) / 2)}
            stroke="#f1f5f9"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          <line
            x1={svgPadding}
            y1={getY(minVal)}
            x2={svgWidth - svgPadding}
            y2={getY(minVal)}
            stroke="#e2e8f0"
            strokeDasharray="4 4"
            strokeWidth="1"
          />

          {/* Area fill */}
          <polygon points={areaPoints} fill={`url(#grad-${color})`} />

          {/* Line stroke */}
          <polyline
            points={points}
            fill="none"
            stroke={colorStyles.stroke}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Data Points */}
          {data.map((d, i) => {
            const cx = getX(i);
            const cy = getY(d.value);
            const isHovered = hoveredIndex === i;
            return (
              <g key={i}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={isHovered ? 5 : 2.5}
                  fill={colorStyles.point}
                  stroke={colorStyles.pointBorder}
                  strokeWidth={isHovered ? 2 : 1}
                  className="transition-all cursor-pointer"
                  onMouseEnter={() => setHoveredIndex(i)}
                  onMouseLeave={() => setHoveredIndex(null)}
                />
              </g>
            );
          })}
        </svg>

        {/* Floating Tooltip */}
        {hoveredData && (
          <div className="absolute top-2 right-2 bg-white border border-slate-200 rounded-md px-3 py-1.5 text-xs font-mono text-slate-800 pointer-events-none shadow-md z-10">
            <div className="font-bold text-slate-900">
              {hoveredData.value} {unit}
            </div>
            <div className="text-slate-500 text-[11px]">
              {hoveredData.label || hoveredData.timestamp}
            </div>
          </div>
        )}
      </div>

      {/* Axis Labels */}
      <div className="flex justify-between text-[11px] font-mono text-slate-400 mt-2 px-1">
        <span>{data[0]?.label || data[0]?.timestamp.substring(11, 16) || 'Start'}</span>
        <span>Min: {minVal}{unit} · Max: {maxVal}{unit}</span>
        <span>{data[data.length - 1]?.label || data[data.length - 1]?.timestamp.substring(11, 16) || 'Latest'}</span>
      </div>
    </div>
  );
};
