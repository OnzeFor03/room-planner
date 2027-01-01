"use client";

import type { CatalogItem } from "@/lib/types";
import { itemHeightM } from "@/lib/types";

function shade(hex: string, amount: number) {
  const n = hex.replace("#", "");
  const rgb = [0, 2, 4].map((i) => {
    const v = parseInt(n.slice(i, i + 2), 16);
    return Math.max(0, Math.min(255, Math.round(v + amount)));
  });
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

export function FurnitureModel({ item }: { item: CatalogItem }) {
  const w = item.widthCm / 100;
  const d = item.depthCm / 100;
  const h = itemHeightM(item);
  const color = item.tint || "#b7a898";
  const dark = shade(color, -28);
  const light = shade(color, 22);

  if (item.category === "rug") {
    return (
      <mesh position={[0, 0.008, 0]} receiveShadow>
        <boxGeometry args={[w, 0.016, d]} />
        <meshStandardMaterial color={color} roughness={0.95} />
      </mesh>
    );
  }

  if (item.category === "sofa") {
    return (
      <group>
        <mesh position={[0, h * 0.28, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h * 0.32, d]} />
          <meshStandardMaterial color={color} roughness={0.82} />
        </mesh>
        <mesh position={[0, h * 0.62, -d * 0.32]} castShadow>
          <boxGeometry args={[w, h * 0.55, d * 0.28]} />
          <meshStandardMaterial color={dark} roughness={0.8} />
        </mesh>
        <mesh position={[-w * 0.46, h * 0.42, 0]} castShadow>
          <boxGeometry args={[w * 0.08, h * 0.38, d * 0.92]} />
          <meshStandardMaterial color={dark} roughness={0.8} />
        </mesh>
        <mesh position={[w * 0.46, h * 0.42, 0]} castShadow>
          <boxGeometry args={[w * 0.08, h * 0.38, d * 0.92]} />
          <meshStandardMaterial color={dark} roughness={0.8} />
        </mesh>
      </group>
    );
  }

  if (item.category === "bed") {
    return (
      <group>
        <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, 0.28, d]} />
          <meshStandardMaterial color={light} roughness={0.86} />
        </mesh>
        <mesh position={[0, h * 0.42, -d * 0.46]} castShadow>
          <boxGeometry args={[w, h * 0.7, 0.08]} />
          <meshStandardMaterial color={dark} roughness={0.7} />
        </mesh>
        <mesh position={[-w * 0.22, 0.38, -d * 0.28]} castShadow>
          <boxGeometry args={[w * 0.32, 0.12, d * 0.18]} />
          <meshStandardMaterial color="#f4efe8" roughness={0.9} />
        </mesh>
        <mesh position={[w * 0.22, 0.38, -d * 0.28]} castShadow>
          <boxGeometry args={[w * 0.32, 0.12, d * 0.18]} />
          <meshStandardMaterial color="#f4efe8" roughness={0.9} />
        </mesh>
      </group>
    );
  }

  if (item.category === "wardrobe" || item.category === "shelf" || item.category === "tv") {
    const shelves = item.category === "shelf" ? 4 : 1;
    return (
      <group>
        <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color={color} roughness={0.62} />
        </mesh>
        {item.category === "wardrobe" ? (
          <mesh position={[0, h / 2, d / 2 + 0.005]}>
            <boxGeometry args={[w * 0.96, h * 0.92, 0.01]} />
            <meshStandardMaterial color={light} roughness={0.5} />
          </mesh>
        ) : null}
        {Array.from({ length: shelves }).map((_, index) => (
          <mesh key={index} position={[0, ((index + 1) * h) / (shelves + 1), d * 0.05]}>
            <boxGeometry args={[w * 0.9, 0.02, d * 0.8]} />
            <meshStandardMaterial color={dark} roughness={0.6} />
          </mesh>
        ))}
      </group>
    );
  }

  if (item.category === "lamp") {
    return (
      <group>
        <mesh position={[0, 0.02, 0]} castShadow>
          <cylinderGeometry args={[w * 0.28, w * 0.32, 0.04, 16]} />
          <meshStandardMaterial color={dark} roughness={0.4} metalness={0.3} />
        </mesh>
        <mesh position={[0, h * 0.48, 0]} castShadow>
          <cylinderGeometry args={[0.015, 0.015, h * 0.9, 8]} />
          <meshStandardMaterial color="#6d6258" metalness={0.4} roughness={0.35} />
        </mesh>
        <mesh position={[0, h * 0.92, 0]} castShadow>
          <cylinderGeometry args={[w * 0.42, w * 0.28, h * 0.16, 16]} />
          <meshStandardMaterial color={light} roughness={0.7} />
        </mesh>
      </group>
    );
  }

  if (item.category === "plant") {
    return (
      <group>
        <mesh position={[0, h * 0.22, 0]} castShadow>
          <cylinderGeometry args={[w * 0.32, w * 0.26, h * 0.4, 12]} />
          <meshStandardMaterial color="#8d6a4f" roughness={0.8} />
        </mesh>
        <mesh position={[0, h * 0.68, 0]} castShadow>
          <sphereGeometry args={[Math.max(w, 0.12) * 0.55, 12, 10]} />
          <meshStandardMaterial color="#5f7d52" roughness={0.85} />
        </mesh>
      </group>
    );
  }

  if (item.category === "chair") {
    return (
      <group>
        <mesh position={[0, h * 0.46, 0]} castShadow>
          <boxGeometry args={[w, 0.06, d]} />
          <meshStandardMaterial color={color} roughness={0.7} />
        </mesh>
        <mesh position={[0, h * 0.74, -d * 0.42]} castShadow>
          <boxGeometry args={[w, h * 0.46, 0.05]} />
          <meshStandardMaterial color={dark} roughness={0.7} />
        </mesh>
        {[
          [-w * 0.38, -d * 0.38],
          [w * 0.38, -d * 0.38],
          [-w * 0.38, d * 0.38],
          [w * 0.38, d * 0.38],
        ].map(([x, z]) => (
          <mesh key={`${x}-${z}`} position={[x, h * 0.22, z]} castShadow>
            <cylinderGeometry args={[0.018, 0.018, h * 0.44, 8]} />
            <meshStandardMaterial color={dark} roughness={0.55} />
          </mesh>
        ))}
      </group>
    );
  }

  return (
    <group>
      <mesh position={[0, h - 0.03, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, 0.05, d]} />
        <meshStandardMaterial color={color} roughness={0.55} />
      </mesh>
      {[
        [-w * 0.42, -d * 0.38],
        [w * 0.42, -d * 0.38],
        [-w * 0.42, d * 0.38],
        [w * 0.42, d * 0.38],
      ].map(([x, z]) => (
        <mesh key={`${x}-${z}`} position={[x, (h - 0.05) / 2, z]} castShadow>
          <boxGeometry args={[0.045, h - 0.05, 0.045]} />
          <meshStandardMaterial color={dark} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}
