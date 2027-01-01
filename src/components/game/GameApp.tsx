import { useEffect, useState } from "react";

import chironRoad from "@/assets/game/chiron-road.jpg.asset.json";
import mustangStore from "@/assets/game/mustang-rtr-store.jpg.asset.json";
import revueltoStore from "@/assets/game/revuelto-store.jpg.asset.json";
import highway from "@/assets/game/rodovia.webp.asset.json";
import svj from "@/assets/game/svj.jpg.asset.json";
import veneno from "@/assets/game/veneno.jpg.asset.json";

type TrackStage = { progress: number; label: string; car?: string };

const TIPS = [
  "Freie antes de mudar de faixa. Em alta velocidade, faça movimentos curtos.",
  "No teclado, pressione C para mudar a câmera e H para buzinar.",
  "Na chuva, mantenha mais distância do trânsito.",
  "Cuidado: 5 batidas fortes e o carro quebra de vez.",
];

const LOADING_PHOTOS: Record<string, string> = {
  revuelto: revueltoStore.url,
  "mustang-rtr": mustangStore.url,
  chiron: chironRoad.url,
  svj: svj.url,
  veneno: veneno.url,
};

let clientPromise: Promise<void> | undefined;

/** The game client is a prebuilt module in public/game that mounts into #highway-client. */
function loadClient() {
  clientPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.type = "module";
    script.src = "/game/index-v6.js";
    script.onload = () => resolve();
    script.onerror = reject;
    document.head.appendChild(script);
  });
  return clientPromise;
}

const isFramed = () => new URLSearchParams(window.location.search).has("frame");

/** On a phone held upright the game runs in a frame turned sideways. */
export function GameApp() {
  const [rotated] = useState(() => !isFramed() && window.innerHeight > window.innerWidth);
  return rotated ? <RotatedGame /> : <Game />;
}

function RotatedGame() {
  const [size, setSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const upright = size.height > size.width;
  return (
    <iframe
      src="/?frame=1"
      title="Supercar Highway Dash"
      allow="autoplay; fullscreen; gamepad"
      className="game-frame"
      onLoad={(event) => event.currentTarget.contentWindow?.focus()}
      style={
        upright
          ? {
              width: size.height,
              height: size.width,
              transform: `translateX(${size.width}px) rotate(90deg)`,
            }
          : { width: size.width, height: size.height }
      }
    />
  );
}

function Game() {
  const [stage, setStage] = useState<TrackStage | null>(null);
  const [tip, setTip] = useState(0);
  const [clientFailed, setClientFailed] = useState(false);
  const [trackFailed, setTrackFailed] = useState(false);
  const loading = stage !== null;

  useEffect(() => {
    const onStage = (event: Event) => setStage((event as CustomEvent<TrackStage | null>).detail);
    const onError = () => setTrackFailed(true);
    window.addEventListener("highway:track-stage", onStage);
    window.addEventListener("highway:track-error", onError);
    loadClient().catch(() => setClientFailed(true));
    return () => {
      window.removeEventListener("highway:track-stage", onStage);
      window.removeEventListener("highway:track-error", onError);
    };
  }, []);

  useEffect(() => {
    if (!loading) return;
    const timer = window.setInterval(() => setTip((n) => (n + 1) % TIPS.length), 2900);
    return () => window.clearInterval(timer);
  }, [loading]);

  const photo = (stage?.car ? LOADING_PHOTOS[stage.car] : undefined) ?? highway.url;

  return (
    <>
      <div id="highway-client" inert={loading} />
      {clientFailed && (
        <div className="track-failed" role="alert">
          Não foi possível abrir o jogo.{" "}
          <button onClick={() => location.reload()}>Tentar novamente</button>
        </div>
      )}
      {trackFailed && !stage && (
        <div className="track-notice" role="alert">
          Não foi possível carregar a pista.{" "}
          <button onClick={() => setTrackFailed(false)}>Fechar</button>
        </div>
      )}
      {stage && (
        <section
          className="track-loading"
          aria-label="Carregando a pista"
          aria-busy={stage.progress < 100}
        >
          <div className="track-loading-photo" style={{ backgroundImage: `url(${photo})` }} />
          <div className="track-loading-brand">
            SUPERCAR <span>HIGHWAY DASH</span>
          </div>
          <div className="track-loading-bottom">
            <div className="track-loading-caption">
              <div>
                <p>PREPARAÇÃO DE CORRIDA</p>
                <h1>CARREGANDO A PISTA</h1>
              </div>
              <strong>
                {stage.progress}
                <span>%</span>
              </strong>
            </div>
            <div
              className="track-loading-bar"
              role="progressbar"
              aria-label="Progresso do carregamento"
              aria-valuenow={stage.progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div style={{ width: `${stage.progress}%` }} />
            </div>
            <div className="track-loading-foot">
              <div role="status">{stage.label}</div>
              <aside>
                <span>DICA DE PILOTAGEM</span>
                <div>{TIPS[tip]}</div>
              </aside>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
