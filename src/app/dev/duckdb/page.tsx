import { notFound } from "next/navigation";
import { SpikeRunner } from "./spike-runner";

// Página de prova técnica (fase 0). Só existe em desenvolvimento.
export default function DuckDBSpikePage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <SpikeRunner />;
}
