import { Suspense } from "react";
import Armory from "@/components/Armory";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Armory />
    </Suspense>
  );
}
