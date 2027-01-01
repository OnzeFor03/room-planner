"use client";

import { useState } from "react";
import ApartmentApp from "@/components/ApartmentApp";
import PlannerApp from "@/components/PlannerApp";
import StaticTools from "@/components/StaticTools";

export default function HomeApp() {
  const [mode, setMode] = useState<"room" | "apartment">("room");
  return (
    <>
      <StaticTools />
      {mode === "apartment" ? (
        <ApartmentApp onRoomMode={() => setMode("room")} />
      ) : (
        <PlannerApp onApartmentMode={() => setMode("apartment")} />
      )}
    </>
  );
}
