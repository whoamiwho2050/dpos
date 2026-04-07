import React from 'react';
import { Star, Flame, Leaf, ChefHat, Sparkles } from 'lucide-react';

const BADGE_CONFIG = {
  new: { label: 'New', icon: Sparkles, color: 'bg-blue-500 text-white' },
  popular: { label: 'Popular', icon: Star, color: 'bg-yellow-500 text-yellow-900' },
  spicy: { label: 'Spicy', icon: Flame, color: 'bg-red-500 text-white' },
  vegetarian: { label: 'Vegetarian', icon: Leaf, color: 'bg-green-500 text-white' },
  'chef-pick': { label: "Chef's Pick", icon: ChefHat, color: 'bg-purple-500 text-white' },
};

function MenuItemBadges({ badges = [], className = '' }) {
  if (!badges || badges.length === 0) return null;

  return (
    <div className={`flex flex-wrap gap-1 ${className}`}>
      {badges.map((badge, index) => {
        const config = BADGE_CONFIG[badge.toLowerCase()] || BADGE_CONFIG.new;
        const Icon = config.icon;
        
        return (
          <span
            key={index}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${config.color} animate-fade-in`}
            style={{ animationDelay: `${index * 50}ms` }}
          >
            <Icon size={10} />
            {config.label}
          </span>
        );
      })}
    </div>
  );
}

export default MenuItemBadges;
