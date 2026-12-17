import { describe, it, expect } from 'vitest';
import { computeResultGrade } from '../src/ui/resultGrade';

describe('result grade (v2.3.0) · regular matches', () => {
  it('wins: S at 220+ damage or 6+ max combo, A at 120+ damage, otherwise B', () => {
    expect(computeResultGrade({ won: true, dealt: 220, maxCombo: 1 })).toBe('S');
    expect(computeResultGrade({ won: true, dealt: 340, maxCombo: 2 })).toBe('S');
    expect(computeResultGrade({ won: true, dealt: 80, maxCombo: 6 })).toBe('S');
    expect(computeResultGrade({ won: true, dealt: 120, maxCombo: 2 })).toBe('A');
    expect(computeResultGrade({ won: true, dealt: 219, maxCombo: 5 })).toBe('A');
    expect(computeResultGrade({ won: true, dealt: 119, maxCombo: 5 })).toBe('B');
    expect(computeResultGrade({ won: true, dealt: 0, maxCombo: 0 })).toBe('B');
  });

  it('losses: B only when damage reaches 180, otherwise C (combo does not lift a loss)', () => {
    expect(computeResultGrade({ won: false, dealt: 180, maxCombo: 0 })).toBe('B');
    expect(computeResultGrade({ won: false, dealt: 400, maxCombo: 9 })).toBe('B');
    expect(computeResultGrade({ won: false, dealt: 179, maxCombo: 9 })).toBe('C');
    expect(computeResultGrade({ won: false, dealt: 0, maxCombo: 0 })).toBe('C');
  });
});

describe('result grade (v2.3.0) · PvE wave trials', () => {
  it('no waves cleared is always C even with high damage', () => {
    expect(computeResultGrade({ won: false, dealt: 300, maxCombo: 9, clearedWaves: 0 })).toBe('C');
  });

  it('grades by cleared waves, with damage / combo able to lift the grade', () => {
    expect(computeResultGrade({ won: true, dealt: 10, maxCombo: 0, clearedWaves: 1 })).toBe('B');
    expect(computeResultGrade({ won: true, dealt: 10, maxCombo: 0, clearedWaves: 2 })).toBe('A');
    expect(computeResultGrade({ won: true, dealt: 10, maxCombo: 0, clearedWaves: 3 })).toBe('S');
    expect(computeResultGrade({ won: true, dealt: 220, maxCombo: 0, clearedWaves: 1 })).toBe('S');
    expect(computeResultGrade({ won: true, dealt: 10, maxCombo: 6, clearedWaves: 1 })).toBe('S');
    expect(computeResultGrade({ won: true, dealt: 120, maxCombo: 0, clearedWaves: 1 })).toBe('A');
  });
});
