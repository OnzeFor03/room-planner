"use client";

import { useMemo, useRef, useState } from "react";
import { apartmentBounds, snapRoom, syncRoomSize, type AptRoom } from "@/lib/apartment";
import type { Opening, WallId } from "@/lib/types";

type Tool = "move" | "door" | "window";

type Props = {
  rooms: AptRoom[];
  selectedId: string | null;
  tool: Tool;
  onSelect: (id: string | null) => void;
  onChange: (rooms: AptRoom[]) => void;
};

const FILL: Record<string, string> = {
  living: "#f7f1e8",
  bedroom: "#f3eee6",
  kitchen: "#eef3f1",
  kids: "#f6efe4",
  office: "#f4f0ea",
  bath: "#e5eef0",
  corridor: "#f8f4ee",
  balcony: "#e8f0e6",
};

function wallPoint(room: AptRoom, wall: WallId, offset: number) {
  if (wall === "north") return { x: room.x + offset * room.widthM, z: room.z };
  if (wall === "south") return { x: room.x + offset * room.widthM, z: room.z + room.depthM };
  if (wall === "west") return { x: room.x, z: room.z + offset * room.depthM };
  return { x: room.x + room.widthM, z: room.z + offset * room.depthM };
}

export default function ApartmentPlan({ rooms, selectedId, tool, onSelect, onChange }: Props) {
  const bounds = useMemo(() => apartmentBounds(rooms), [rooms]);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; dx: number; dz: number; mode: "move" | "resize" } | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const pad = 0.7;
  const view = `${bounds.minX - pad} ${bounds.minZ - pad} ${bounds.width + pad * 2} ${bounds.depth + pad * 2}`;

  function localPoint(event: React.PointerEvent) {
    const svg = svgRef.current;
    if (!svg) return null;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const local = point.matrixTransform(matrix.inverse());
    return { x: local.x, z: local.y };
  }

  function updateRoom(id: string, patch: Partial<AptRoom>) {
    onChange(rooms.map((room) => (room.id === id ? syncRoomSize({ ...room, ...patch }) : room)));
  }

  function placeOpening(room: AptRoom, point: { x: number; z: number }) {
    const distances: { wall: WallId; dist: number; offset: number }[] = [
      { wall: "north", dist: Math.abs(point.z - room.z), offset: (point.x - room.x) / room.widthM },
      { wall: "south", dist: Math.abs(point.z - (room.z + room.depthM)), offset: (point.x - room.x) / room.widthM },
      { wall: "west", dist: Math.abs(point.x - room.x), offset: (point.z - room.z) / room.depthM },
      { wall: "east", dist: Math.abs(point.x - (room.x + room.widthM)), offset: (point.z - room.z) / room.depthM },
    ];
    distances.sort((a, b) => a.dist - b.dist);
    const hit = distances[0];
    if (!hit || hit.offset < 0.08 || hit.offset > 0.92) return;
    const opening: Opening = {
      id: Math.random().toString(36).slice(2, 9),
      kind: tool === "door" ? "door" : "window",
      wall: hit.wall,
      offset: hit.offset,
      widthM: tool === "door" ? 0.86 : 1.3,
      heightM: tool === "door" ? 2.05 : 1.35,
      sillM: tool === "door" ? 0 : 0.9,
    };
    updateRoom(room.id, { analysis: { ...room.analysis, openings: [...room.analysis.openings, opening] } });
    setOpeningId(opening.id);
  }

  return (
    <svg
      ref={svgRef}
      className="plan-svg"
      viewBox={view}
      onPointerDown={() => {
        if (tool === "move") onSelect(null);
      }}
      onPointerMove={(event) => {
        const point = localPoint(event);
        if (!point || !drag.current) return;
        const room = rooms.find((entry) => entry.id === drag.current?.id);
        if (!room) return;
        if (drag.current.mode === "resize") {
          const widthM = Math.max(1.2, point.x - room.x);
          const depthM = Math.max(1.1, point.z - room.z);
          updateRoom(room.id, { widthM, depthM, areaM2: widthM * depthM });
          return;
        }
        const moved = snapRoom({ ...room, x: point.x - drag.current.dx, z: point.z - drag.current.dz }, rooms);
        updateRoom(room.id, { x: moved.x, z: moved.z });
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
    >
      <rect x={bounds.minX - pad} y={bounds.minZ - pad} width={bounds.width + pad * 2} height={bounds.depth + pad * 2} fill="#efe6db" />
      {rooms.map((room) => (
        <g key={room.id}>
          <rect
            x={room.x}
            y={room.z}
            width={room.widthM}
            height={room.depthM}
            fill={FILL[room.type] ?? "#fffaf6"}
            stroke={selectedId === room.id ? "#8c5a3c" : "#5c4638"}
            strokeWidth={selectedId === room.id ? 0.08 : 0.055}
            onPointerDown={(event) => {
              event.stopPropagation();
              onSelect(room.id);
              const point = localPoint(event);
              if (!point) return;
              if (tool === "door" || tool === "window") {
                placeOpening(room, point);
                return;
              }
              drag.current = { id: room.id, dx: point.x - room.x, dz: point.z - room.z, mode: "move" };
              (event.target as Element).setPointerCapture?.(event.pointerId);
            }}
          />
          <text x={room.x + 0.16} y={room.z + 0.38} fontSize={0.28} fill="#2b241f">
            {room.name}
          </text>
          <text x={room.x + 0.16} y={room.z + 0.7} fontSize={0.22} fill="#6f645b">
            {room.areaM2.toFixed(1)} м²
          </text>
          {room.analysis.openings.map((opening) => {
            const point = wallPoint(room, opening.wall, opening.offset);
            const horizontal = opening.wall === "north" || opening.wall === "south";
            const half = opening.widthM / 2;
            return (
              <g
                key={opening.id}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  setOpeningId(opening.id);
                  onSelect(room.id);
                }}
              >
                <line
                  x1={horizontal ? point.x - half : point.x}
                  y1={horizontal ? point.z : point.z - half}
                  x2={horizontal ? point.x + half : point.x}
                  y2={horizontal ? point.z : point.z + half}
                  stroke={opening.kind === "door" ? "#8c5a3c" : "#6f93a8"}
                  strokeWidth={openingId === opening.id ? 0.12 : 0.08}
                  strokeLinecap="round"
                />
              </g>
            );
          })}
          {selectedId === room.id && tool === "move" ? (
            <rect
              x={room.x + room.widthM - 0.18}
              y={room.z + room.depthM - 0.18}
              width={0.28}
              height={0.28}
              rx={0.04}
              fill="#8c5a3c"
              onPointerDown={(event) => {
                event.stopPropagation();
                drag.current = { id: room.id, dx: 0, dz: 0, mode: "resize" };
              }}
            />
          ) : null}
        </g>
      ))}
    </svg>
  );
}

export function removeOpening(rooms: AptRoom[], roomId: string, openingId: string) {
  return rooms.map((room) =>
    room.id === roomId
      ? { ...room, analysis: { ...room.analysis, openings: room.analysis.openings.filter((opening) => opening.id !== openingId) } }
      : room,
  );
}
