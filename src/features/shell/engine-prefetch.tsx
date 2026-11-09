"use client";

import { useEffect } from "react";
import { prefetchEngine } from "@/engine/browser-runner";

/** Carrega o motor de cálculo em segundo plano assim que a pessoa entra no app. */
export function EnginePrefetch() {
  useEffect(() => prefetchEngine(), []);
  return null;
}
