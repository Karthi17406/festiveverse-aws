export function Lighting({ entered }: { entered: boolean }) {
  return (
    <>
      <fogExp2
        attach="fog"
        args={entered ? ["#b9c6d9", 0.00113] : ["#455992", 0.019]}
      />
      <hemisphereLight args={["#dceaff", "#6861bd", entered ? 1.14 : 1.65]} />
      <directionalLight
        castShadow={entered}
        shadow-autoUpdate={false}
        shadow-needsUpdate={true}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-101}
        shadow-camera-right={101}
        shadow-camera-top={101}
        shadow-camera-bottom={-101}
        shadow-camera-far={350}
        shadow-bias={-0.00035}
        shadow-normalBias={0.07}
        shadow-radius={3}
        position={entered ? [-123, 88, 54] : [-98, 140, 42]}
        color={entered ? "#ffdfbf" : "#adcaff"}
        intensity={entered ? 1.45 : 1.7}
      />
      <pointLight position={[0, 2, 3]} intensity={22} color="#ff9935" />
    </>
  );
}
