"use client";

import { useState } from "react";
import ApartmentApp from "@/components/ApartmentApp";
import PlannerApp from "@/components/PlannerApp";

export default function HomeApp() {
  const [mode, setMode] = useState<"room" | "apartment">("room");
  if (mode === "apartment") return <ApartmentApp onRoomMode={() => setMode("room")} />;
  return <PlannerApp onApartmentMode={() => setMode("apartment")} />;
}
