import { Canvas } from "@react-three/fiber";
import { useAnimations } from "@react-three/drei";
import { useState, useEffect, useRef } from "react";
import { RotateCcw, RotateCw } from "lucide-react";
import { coats, useOutfit, type Coat } from "../world/outfit";
export function Model({ coat }: { coat: Coat }) {
  const { scene, animations } = useOutfit(coat);
  const { actions } = useAnimations(animations, scene);
  useEffect(() => {
    actions.Idle?.play();
  }, [actions]);
  return <primitive object={scene} position-y={-0.96} dispose={null} />;
}
export function Wardrobe({
  coat,
  change,
}: {
  coat: Coat;
  change: (value: Coat) => void;
}) {
  const [angle, turn] = useState(Math.PI);
  const x = useRef(0);
  return (
    <>
      <div className="preview">
        <button aria-label="Rotate left" onClick={() => turn(angle - 0.6)}>
          <RotateCcw />
        </button>
        <div
          style={{ height: "100%", touchAction: "none", cursor: "grab" }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            x.current = e.clientX;
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              const dx = e.clientX - x.current;
              x.current = e.clientX;
              turn((a) => a + dx * 0.02);
            }
          }}
        >
          <Canvas camera={{ position: [0, 0, 3.2], fov: 40 }} dpr={[1, 1.5]}>
            <ambientLight intensity={1.6} />
            <directionalLight position={[3, 4, 5]} intensity={2.4} />
            <group rotation-y={angle}>
              <Model key={coat} coat={coat} />
            </group>
          </Canvas>
        </div>
        <button aria-label="Rotate right" onClick={() => turn(angle + 0.6)}>
          <RotateCw />
        </button>
      </div>
      <div className="swatches">
        {(Object.keys(coats) as Coat[]).map((c) => (
          <button
            key={c}
            style={{ background: coats[c] }}
            aria-pressed={coat === c}
            aria-label={c}
            onClick={() => change(c)}
          />
        ))}
      </div>
      <p>{coat} coat · Drag to rotate</p>
    </>
  );
}
