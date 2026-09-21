"use client";

import { useEffect } from "react";

import { trackGoal, type Goal } from "@/lib/metrika";

/**
 * Достигает цель один раз при монтировании. Для страниц, которые сами по
 * себе означают успех — например, возврат после оплаты. Ничего не рендерит.
 */
export function TrackGoalOnMount({ goal }: { goal: Goal }) {
  useEffect(() => {
    trackGoal(goal);
  }, [goal]);

  return null;
}
