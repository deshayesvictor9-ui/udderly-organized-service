// Sonnerie d'un nouveau message quand l'application est ouverte : deux notes courtes, sans fichier audio.
let contexte: AudioContext | null = null;

function ouvrir(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const Classe = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Classe) return null;
    contexte ??= new Classe();
    if (contexte.state === "suspended") void contexte.resume().catch(() => undefined);
    return contexte;
  } catch {
    return null;
  }
}

/** À appeler au premier appui sur l'écran : le navigateur refuse tout son avant un geste de l'utilisateur. */
export function preparerSon(): void {
  ouvrir();
}

/** Deux notes montantes et une vibration. Ne lève jamais d'erreur : un téléphone muet reste simplement muet. */
export function sonnerMessage(): void {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate([200, 100, 200]);
  } catch {
    // Vibration refusée par le navigateur.
  }
  const ctx = ouvrir();
  if (!ctx) return;
  try {
    const debut = ctx.currentTime + 0.02;
    [880, 1175].forEach((frequence, i) => {
      const t = debut + i * 0.17;
      const note = ctx.createOscillator();
      const volume = ctx.createGain();
      note.type = "sine";
      note.frequency.value = frequence;
      volume.gain.setValueAtTime(0.0001, t);
      volume.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      note.connect(volume).connect(ctx.destination);
      note.start(t);
      note.stop(t + 0.18);
    });
  } catch {
    // Son indisponible sur cet appareil.
  }
}
