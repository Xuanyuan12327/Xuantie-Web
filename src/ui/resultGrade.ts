/**
 * 对局评级：结算徽章与分享卡共用的唯一公式。
 * 常规对局：胜 S/A/B、负 B/C（沿用 v2.1 分享卡口径）；PvE 试炼按清空波次 + 伤害/连击评 S/A/B、未清空 C。
 */
export type ResultGrade = 'S' | 'A' | 'B' | 'C';

export interface ResultGradeInput {
  won: boolean;
  dealt: number;
  maxCombo: number;
  /** 仅 PvE 试炼传入：清空波次。 */
  clearedWaves?: number;
}

export function computeResultGrade(input: ResultGradeInput): ResultGrade {
  const { won, dealt, maxCombo, clearedWaves } = input;
  if (clearedWaves !== undefined) {
    if (clearedWaves <= 0) return 'C';
    if (clearedWaves >= 3 || dealt >= 220 || maxCombo >= 6) return 'S';
    if (clearedWaves >= 2 || dealt >= 120) return 'A';
    return 'B';
  }
  if (won) return dealt >= 220 || maxCombo >= 6 ? 'S' : dealt >= 120 ? 'A' : 'B';
  return dealt >= 180 ? 'B' : 'C';
}
