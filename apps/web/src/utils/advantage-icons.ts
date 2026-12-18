import {
  Brush,
  Clock,
  Coffee,
  Eye,
  Flower2,
  Gem,
  Hand,
  Scissors,
  ShieldCheck,
  Sparkles,
  Star,
  Tag,
} from '@lucide/vue';

// These keys are stored in existing home blocks and service categories.
export const contentIcons = [
  { key: 'tag', label: 'Ценник', icon: Tag },
  { key: 'shield', label: 'Защита', icon: ShieldCheck },
  { key: 'clock', label: 'Часы', icon: Clock },
  { key: 'coffee', label: 'Кофе', icon: Coffee },
  { key: 'star', label: 'Звезда', icon: Star },
  { key: 'scissors', label: 'Ножницы', icon: Scissors },
  { key: 'sparkles', label: 'Сияние', icon: Sparkles },
  { key: 'eye', label: 'Глаз', icon: Eye },
  { key: 'hand', label: 'Рука', icon: Hand },
  { key: 'brush', label: 'Кисть', icon: Brush },
  { key: 'flower', label: 'Цветок', icon: Flower2 },
  { key: 'gem', label: 'Кристалл', icon: Gem },
] as const;

export function contentIcon(key: string) {
  return contentIcons.find((item) => item.key === key)?.icon;
}
