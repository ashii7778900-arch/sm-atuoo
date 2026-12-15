export function drawStoryCharacterAndScene(
  ctx: CanvasRenderingContext2D,
  options: {
    characterType?: string;
    width: number;
    height: number;
    accentHex: string;
    elapsedSec: number;
    aspectRatio: "9:16" | "16:9" | "1:1";
  }
) {
  const { width, height, accentHex, elapsedSec, aspectRatio } = options;
  const type = String(options.characterType || "storyteller_default").toLowerCase();
  const centerX = width / 2;
  const stageY = height * (aspectRatio === "16:9" ? 0.44 : 0.43);
  const floatOffset = Math.sin(elapsedSec * 2.4) * 8;
  const scale = aspectRatio === "16:9" ? 1.05 : 1.0;

  ctx.save();
  ctx.translate(centerX, stageY + floatOffset);
  ctx.scale(scale, scale);

  // Backlight halo behind character
  const halo = ctx.createRadialGradient(0, -10, 12, 0, -10, 170);
  halo.addColorStop(0, `${accentHex}55`);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, -10, 170, 0, Math.PI * 2);
  ctx.fill();

  if (type === "ai_robot") {
    // Glowing AI Android & Hologram Rings
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 45, 95, 22, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Torso
    ctx.fillStyle = "#0F172A";
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-48, -10, 96, 86, 20);
    ctx.fill();
    ctx.stroke();

    // Chest reactor core
    const pulse = 10 + Math.sin(elapsedSec * 6) * 3;
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(0, 26, pulse, 0, Math.PI * 2);
    ctx.fill();

    // Head
    ctx.fillStyle = "#1E293B";
    ctx.beginPath();
    ctx.roundRect(-38, -82, 76, 62, 18);
    ctx.fill();
    ctx.stroke();

    // Glowing Visor Eyes
    ctx.fillStyle = "#38BDF8";
    ctx.beginPath();
    ctx.roundRect(-24, -60, 48, 16, 8);
    ctx.fill();

    // Antenna
    ctx.beginPath();
    ctx.moveTo(0, -82);
    ctx.lineTo(0, -102);
    ctx.stroke();
    ctx.fillStyle = "#FDE047";
    ctx.beginPath();
    ctx.arc(0, -106, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === "warrior_hero") {
    // Fortress arches in background
    ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
    ctx.beginPath();
    ctx.roundRect(-140, -110, 280, 190, [140, 140, 0, 0]);
    ctx.fill();

    // Flowing Hero Cape
    const capeWave = Math.sin(elapsedSec * 4) * 14;
    ctx.fillStyle = "#991B1B";
    ctx.beginPath();
    ctx.moveTo(-26, -24);
    ctx.quadraticCurveTo(-92 + capeWave, 30, -82 + capeWave, 96);
    ctx.lineTo(35, 86);
    ctx.closePath();
    ctx.fill();

    // Warrior Body Silhouette + Armor
    ctx.fillStyle = "#0F172A";
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-36, 82);
    ctx.lineTo(-26, -24);
    ctx.lineTo(26, -24);
    ctx.lineTo(36, 82);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Head & Turban / Crown
    ctx.fillStyle = "#0F172A";
    ctx.beginPath();
    ctx.arc(0, -52, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.ellipse(0, -68, 28, 12, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Gleaming Raised Sword
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(42, 24);
    ctx.lineTo(96, -78);
    ctx.stroke();
    ctx.strokeStyle = "#F59E0B";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(32, 16);
    ctx.lineTo(56, 30);
    ctx.stroke();
  } else if (type === "entrepreneur") {
    // City Skyline Bars & Growth Graph
    const heights = [45, 70, 95, 130];
    ctx.fillStyle = `${accentHex}44`;
    heights.forEach((hBar, idx) => {
      ctx.fillRect(-130 + idx * 70, 90 - hBar, 38, hBar);
    });

    // Tailored Suit Silhouette
    ctx.fillStyle = "#0F172A";
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-42, 90);
    ctx.lineTo(-30, -18);
    ctx.lineTo(30, -18);
    ctx.lineTo(42, 90);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tie / Gold Accent
    ctx.fillStyle = "#F59E0B";
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(-7, 26);
    ctx.lineTo(0, 42);
    ctx.lineTo(7, 26);
    ctx.closePath();
    ctx.fill();

    // Head
    ctx.fillStyle = "#0F172A";
    ctx.beginPath();
    ctx.arc(0, -48, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rising Trend Arrow
    ctx.strokeStyle = "#10B981";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-110, 20);
    ctx.lineTo(-55, -20);
    ctx.lineTo(0, -5);
    ctx.lineTo(95, -80);
    ctx.stroke();
  } else if (type === "explorer_space") {
    // Orbiting Planet
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(-85, -65, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#FDE047";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(-85, -65, 52, 12, -0.35, 0, Math.PI * 2);
    ctx.stroke();

    // Astronaut Suit
    ctx.fillStyle = "#F8FAFC";
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-34, -18, 68, 84, 22);
    ctx.fill();
    ctx.stroke();

    // Helmet & Gold Visor
    ctx.fillStyle = "#F8FAFC";
    ctx.beginPath();
    ctx.arc(0, -52, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#0284C7";
    ctx.beginPath();
    ctx.ellipse(0, -52, 20, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === "deep_sea") {
    // Light rays from ocean surface
    ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
    ctx.beginPath();
    ctx.moveTo(-40, -140);
    ctx.lineTo(-140, 100);
    ctx.lineTo(140, 100);
    ctx.lineTo(40, -140);
    ctx.closePath();
    ctx.fill();

    // Submarine Body
    ctx.fillStyle = "#0F172A";
    ctx.strokeStyle = "#38BDF8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 10, 92, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-20, -52, 40, 26);

    // Glowing Portholes
    [-40, 0, 40].forEach((px) => {
      ctx.fillStyle = "#FDE047";
      ctx.beginPath();
      ctx.arc(px, 10, 11, 0, Math.PI * 2);
      ctx.fill();
    });

    // Animated Bubbles
    for (let b = 0; b < 5; b++) {
      const by = 40 - ((elapsedSec * 45 + b * 35) % 150);
      ctx.strokeStyle = "rgba(186,230,253,0.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(85 + b * 12, by, 5 + (b % 3) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (type === "detective_mystery") {
    // Spotlight Cone
    ctx.fillStyle = "rgba(253, 224, 71, 0.12)";
    ctx.beginPath();
    ctx.moveTo(0, -140);
    ctx.lineTo(-130, 100);
    ctx.lineTo(130, 100);
    ctx.closePath();
    ctx.fill();

    // Trench Coat Silhouette
    ctx.fillStyle = "#020617";
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-44, 92);
    ctx.lineTo(-26, -20);
    ctx.lineTo(26, -20);
    ctx.lineTo(44, 92);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Fedora Hat & Head
    ctx.fillStyle = "#020617";
    ctx.beginPath();
    ctx.arc(0, -48, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-34, -64, 68, 7);
    ctx.beginPath();
    ctx.roundRect(-22, -84, 44, 22, 8);
    ctx.fill();

    // Magnifying Lens Clue
    ctx.strokeStyle = "#FDE047";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(64, -10, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(80, 6);
    ctx.lineTo(104, 30);
    ctx.stroke();
  } else if (type === "family_drama") {
    // Warm Crescent Moon / Window Light
    ctx.fillStyle = "rgba(251, 191, 36, 0.25)";
    ctx.beginPath();
    ctx.arc(0, -35, 95, 0, Math.PI * 2);
    ctx.fill();

    // Left Character
    ctx.fillStyle = "#0F172A";
    ctx.beginPath();
    ctx.arc(-36, -34, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-60, -10, 48, 92, 18);
    ctx.fill();

    // Right Character
    ctx.beginPath();
    ctx.arc(36, -28, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(12, -4, 48, 86, 18);
    ctx.fill();

    // Glowing Heart / Bond Spark
    ctx.fillStyle = "#F43F5E";
    ctx.beginPath();
    ctx.arc(0, -4, 9 + Math.sin(elapsedSec * 4) * 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === "luxury_car") {
    // Speed Horizon Lines
    ctx.strokeStyle = `${accentHex}88`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-160, 56);
    ctx.lineTo(160, 56);
    ctx.stroke();

    // Supercar Silhouette
    ctx.fillStyle = "#0F172A";
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-125, 44);
    ctx.lineTo(-108, 12);
    ctx.lineTo(-42, -24);
    ctx.lineTo(38, -24);
    ctx.lineTo(95, 8);
    ctx.lineTo(128, 18);
    ctx.lineTo(125, 44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Neon Wheels
    [-68, 68].forEach((wx) => {
      ctx.fillStyle = "#020617";
      ctx.strokeStyle = "#38BDF8";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(wx, 44, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Headlight Glow
    ctx.fillStyle = "#FDE047";
    ctx.beginPath();
    ctx.ellipse(118, 22, 12, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === "scholar_student") {
    // Open Glowing Book
    ctx.fillStyle = "#F8FAFC";
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 68);
    ctx.quadraticCurveTo(-55, 45, -102, 64);
    ctx.lineTo(-92, 16);
    ctx.quadraticCurveTo(-48, 0, 0, 22);
    ctx.quadraticCurveTo(48, 0, 92, 16);
    ctx.lineTo(102, 64);
    ctx.quadraticCurveTo(55, 45, 0, 68);
    ctx.fill();
    ctx.stroke();

    // Scholar Figure behind book
    ctx.fillStyle = "#0F172A";
    ctx.beginPath();
    ctx.arc(0, -48, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-34, -22, 68, 46, 16);
    ctx.fill();

    // Wisdom Light Rays
    ctx.fillStyle = "#FDE047";
    for (let s = -2; s <= 2; s++) {
      ctx.beginPath();
      ctx.arc(s * 28, -90 + Math.sin(elapsedSec * 3 + s) * 6, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Storyteller Studio Microphone & Presenter Silhouette
    ctx.fillStyle = "#0F172A";
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -44, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-38, -14, 76, 86, 24);
    ctx.fill();
    ctx.stroke();

    // Podcast / Studio Mic
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.roundRect(46, -24, 20, 36, 10);
    ctx.fill();
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(56, 12);
    ctx.lineTo(56, 56);
    ctx.stroke();
  }

  ctx.restore();
}
