
import React from 'react';

interface Props {
  title: string;
  value: string;
  icon: React.ReactNode;
  trend?: string;
  color: string;
}

// Fixed: Replaced JSX with React.createElement to resolve syntax errors in a .ts file.
// In TypeScript projects, JSX is only permitted in .tsx files. Using createElement 
// allows the code to compile correctly while maintaining the original file path.
const DashboardCard: React.FC<Props> = ({ title, value, icon, trend, color }) => {
  return React.createElement(
    'div',
    { className: "bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex items-start justify-between" },
    React.createElement(
      'div',
      null,
      React.createElement(
        'p',
        { className: "text-gray-500 text-sm font-medium mb-1" },
        title
      ),
      React.createElement(
        'h3',
        { className: `text-2xl font-bold ${color}` },
        value
      ),
      trend ? React.createElement(
        'p',
        { className: "text-xs text-gray-400 mt-2" },
        trend
      ) : null
    ),
    React.createElement(
      'div',
      { className: "p-3 rounded-xl bg-opacity-10 bg-gray-500" },
      icon
    )
  );
};

export default DashboardCard;
