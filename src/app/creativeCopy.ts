// Emotional descriptions for the existing themes/presets, not new settings.
import type { ThemeId } from "../engine/config/showConfig";
type Copy = { nameZh: string; nameEn: string };

export const THEME_MOODS: Record<ThemeId, Copy> = {
  "midnight-gold": { nameZh: "温柔 · 深情", nameEn: "Warm · Tender" },
  "neon-future": { nameZh: "梦幻 · 热烈", nameEn: "Vivid · Electric" },
  "moonlit-city": { nameZh: "宁静 · 思念", nameEn: "Quiet · Dreamlike" },
  "winter-letter": { nameZh: "雪落 · 暖意", nameEn: "Snow · Warmth" },
  "harbor-lights": { nameZh: "辽阔 · 自由", nameEn: "Open · Serene" },
  "minimal-noir": { nameZh: "克制 · 纯粹", nameEn: "Spare · Pure" },
  "painted-night": { nameZh: "笔触 · 微光", nameEn: "Brushed · Glowing" },
  "starry-night": { nameZh: "旋涌 · 炽热", nameEn: "Swirling · Ardent" },
};

export const PRESET_MOODS: Record<string, Copy> = {
  "romantic-letter": { nameZh: "星火汇聚，温柔呼吸", nameEn: "Gathering lights, soft breath" },
  "city-awakens": { nameZh: "楼群渐亮，层层起伏", nameEn: "Rising lights, building waves" },
  "future-pulse": { nameZh: "流光扫描，脉冲节奏", nameEn: "Scanning light, flowing pulses" },
  "midnight-confession": { nameZh: "星落如雨，心跳回响", nameEn: "Falling stars, heartbeat" },
  "starlight-blessing": { nameZh: "涟漪展开，星光闪烁", nameEn: "Rippling light, gentle twinkle" },
  "festival": { nameZh: "连锁点亮，暖色流转", nameEn: "Cascading light, changing hues" },
  "silent-memorial": { nameZh: "缓缓升起，安静停留", nameEn: "Slow rise, quiet stillness" },
  "poetic-night": { nameZh: "灯光流淌，轻盈散落", nameEn: "Flowing light, drifting away" },
};
