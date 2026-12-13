import { NeatGradient } from "https://esm.sh/@firecms/neat";

const canvas = document.getElementById("gradient");

if (canvas) {
    const gradient = new NeatGradient({
        ref: canvas,
        colors: [
            { color: "#000000", enabled: true },
            { color: "#4448F3", enabled: false },
            { color: "#0009FF", enabled: true },
            { color: "#E4E4E4", enabled: false },
            { color: "#F6FFFF", enabled: false }
        ],
        speed: 4,
        horizontalPressure: 4,
        verticalPressure: 5,
        waveFrequencyX: 1,
        waveFrequencyY: 2,
        waveAmplitude: 10,
        secondaryWaveEnabled: false,
        shadows: 4,
        highlights: 7,
        colorBrightness: 1,
        colorSaturation: 0,
        wireframe: false,
        antialias: false,
        colorBlending: 7,
        backgroundColor: "#000000",
        backgroundAlpha: 1,
        grainScale: 4,
        grainSparsity: 0,
        grainIntensity: 0.2,
        grainSpeed: 2.2,
        resolution: 0.65,
        yOffset: 0,
        yOffsetWaveMultiplier: 5,
        yOffsetColorMultiplier: 4.5,
        yOffsetFlowMultiplier: 5.5,
        flowDistortionA: 0.4,
        flowDistortionB: 3,
        flowScale: 3.3,
        flowEase: 0.53,
        flowEnabled: true,
        enableProceduralTexture: false,
        proceduralBackgroundColor: "#000000",
        domainWarpEnabled: false,
        vignetteIntensity: 0,
        fresnelEnabled: false,
        iridescenceEnabled: false,
        prismEdgeEnabled: false,
        bloomIntensity: 0,
        chromaticAberration: 0,
        shapeType: "plane",
        silhouetteFade: 0.25,
        cylinderFade: 0.08,
        ribbonFade: 0.05,
        flatShading: true,
        cameraLock: true,
        cameraX: 0,
        cameraY: 0,
        cameraZ: 0,
        cameraRotationX: 0,
        cameraRotationY: 0,
        cameraRotationZ: 0,
        cameraZoom: 1
    });

    window.addEventListener(
        "scroll",
        () => {
            gradient.yOffset = window.scrollY;
        },
        { passive: true }
    );
}
